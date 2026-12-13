#!/usr/bin/env python3
"""FGM LAB: inspect a local Fluent CFF .cas.h5 and write a small import JSON.

Usage: python fluent-case-extract.py CASE.cas.h5 [-o CASE.fgm-case.json]
Requires h5py (python -m pip install h5py). Reads settings and cell-zone index
ranges only; no solver, no network, no solution arrays, no overwrites.
"""
import argparse
import json
import math
from pathlib import Path
import re
import sys

LIMIT = 12 * 1024 * 1024
NUM = r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?'


def hard_node(group, path, h5py):
    """Do not resolve external or symbolic links into other files."""
    node = group
    for part in path.strip('/').split('/'):
        if not isinstance(node, h5py.Group) or not isinstance(node.get(part, getlink=True), h5py.HardLink):
            return None
        node = node.get(part)
    return node


def dataset_text(group, name, h5py):
    node = hard_node(group, name, h5py)
    if not isinstance(node, h5py.Dataset) or node.size > LIMIT or node.nbytes > LIMIT:
        return ''
    if node.is_virtual or node.external or node.id.get_storage_size() > LIMIT:
        return ''
    if node.size == 1:
        value = node[()] if node.ndim == 0 else node[(0,) * node.ndim]
    elif node.dtype.kind in ('S', 'u') and node.dtype.itemsize == 1:
        value = node[()].tobytes()
    else:
        return ''
    if isinstance(value, bytes):
        return value[:LIMIT].decode('utf-8', errors='replace').strip('\0 \r\n')
    return str(value)[:LIMIT].strip('\0 \r\n') if isinstance(value, str) else ''


def pair_number(code, key, *, units=None):
    suffix = '' if not units else r'(?:\s*\[' + units + r'\])?'
    results = []
    pattern = r'\(\s*' + re.escape(key) + r'\s+(?:\.\s*)?(?:"\s*(' + NUM + ')' + suffix + r'\s*"|(' + NUM + r'))\s*\)'
    for a, b in re.findall(pattern, code, re.I):
        result = float(re.sub('[dD]', 'e', a or b))
        if math.isfinite(result):
            results.append(result)
    return results[0] if results and len(set(results)) == 1 else None


def pair_bool(code, key):
    values = set(re.findall(r'\(\s*' + re.escape(key) + r'\s+(?:\.\s*)?(#[tf])\s*\)', code, re.I))
    return (next(iter(values)).lower() == '#t') if len(values) == 1 else None


def mesh_cell_count(case, h5py):
    meshes = hard_node(case, 'meshes', h5py)
    if not isinstance(meshes, h5py.Group):
        return None
    ranges = []
    keys = [k for k in meshes.keys() if re.fullmatch(r'\d+', k)]
    if len(keys) != 1:
        return None  # Do not merge multiple mesh domains.
    stem = keys[0] + '/cells/zoneTopology/'
    for kind in ('minId', 'maxId'):
        ds = hard_node(meshes, stem + kind, h5py)
        if (not isinstance(ds, h5py.Dataset) or not (0 < ds.size <= 100000)
                or ds.dtype.kind not in 'ui' or ds.is_virtual or ds.external):
            return None
        ranges.append([int(v) for v in ds[()].ravel()])
    if len(ranges[0]) != len(ranges[1]):
        return None
    pairs = sorted(zip(*ranges))
    if any(a < 1 or b < a or (i and pairs[i-1][1] >= a) for i, (a, b) in enumerate(pairs)):
        return None
    return sum(b - a + 1 for a, b in pairs)


def extract(path, h5py):
    facts, warnings = [], []
    def add(key, value, source, kind='read'):
        if value is not None:
            facts.append(dict(key=key, value=value, source=source, kind=kind))

    with h5py.File(path, 'r') as case:
        setup = dataset_text(case, 'settings/Rampant Variables', h5py)
        version = dataset_text(case, 'settings/Version', h5py)
        version_match = re.search(r'\b(?:\d{4}\s*R[123]|\d{2,}\.\d+(?:\.\d+)?)\b', version)
        add('version', version_match.group(0) if version_match else None, 'settings/Version')
        add('gridSize', mesh_cell_count(case, h5py), 'meshes/cells/zoneTopology; non-overlapping inclusive ranges')
        if setup:
            for key in ('operating-pressure-expr', 'operating-pressure'):
                p = pair_number(setup, key, units='Pa')
                if p is not None:
                    if p >= 0:
                        add('operating', p / 1000, 'saved RP variable: '+key+' (Pa, not ambient)')
                    break
            unsteady = pair_bool(setup, 'rp-unsteady?')
            if unsteady is not None:
                add('steady', '瞬态' if unsteady else '稳态', 'saved RP flag: rp-unsteady?; confirm active run')
            dt = pair_number(setup, 'physical-time-step-expr', units=r's|sec')
            if dt is not None and dt > 0 and unsteady is True:
                add('dt', dt, 'saved RP variable: physical-time-step-expr (s)')
            xyz = [pair_number(setup, 'gravity/'+a+'-expr', units=r'm/s(?:\^?2|\*\*2)') for a in 'xyz']
            if all(x is not None for x in xyz):
                add('gravity', ', '.join('{:g}'.format(g) for g in xyz), 'saved gravity components, activation to confirm', 'hint')
            else:
                warnings.append('重力向量未完整识别；以 Input Summary 为准。')
        else:
            warnings.append('未读取到此格式的 RP 设置；请添加 Input Summary。')
    return {'schema':'fgm-fluent-case-v1','case_name':path.name,
            'facts':facts,'warnings':warnings+['保存的是算例元数据，不含监测历史或解场。']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('case', type=Path, help='本机 Fluent .cas.h5 算例文件')
    parser.add_argument('-o','--output', type=Path, help='不覆盖现有文件；默认保存在算例旁边')
    args = parser.parse_args()
    src = args.case
    if not src.name.lower().endswith('.cas.h5') or not src.is_file():
        parser.error('请选择已有的 .cas.h5 文件；其他格式请从 Fluent 导出 Input Summary。')
    try:
        import h5py
    except ImportError:
        parser.exit(2,'缺少 h5py。先运行：python -m pip install h5py\n')
    dest = args.output or src.with_name(src.name[:-7]+'.fgm-case.json')
    try:
        data = extract(src, h5py)
        if not data['facts']:
            parser.exit(2,'这份算例没有可识别元数据。请从 Fluent 导出 Input Summary。\n')
        with dest.open('x', encoding='utf-8') as f:
            json.dump(data,f,ensure_ascii=False,indent=2)
            f.write('\n')
    except FileExistsError:
        parser.exit(2,'目标 JSON 已存在；为避免覆盖，请用 -o 指定新文件名。\n')
    except (OSError, ValueError, TypeError, RuntimeError) as e:
        parser.exit(2,'无法读取该算例：'+str(e)+'\n')
    print('已生成 '+str(dest)+'，请拖入 FGM LAB。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
