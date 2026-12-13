import {db} from "hatchable";
export const access="member";
export const methods=["GET","POST","DELETE"];
export default async function(req,res){
if(req.method==="GET"){if(req.query.id){const {rows}=await db.query("SELECT id,data,created_at FROM imported_datasets WHERE id=$1",[req.query.id]);return rows.length?res.json(rows[0]):res.status(404).json({error:"不存在"});}
const {rows}=await db.query("SELECT id,data->>'name' AS name,data->>'sheet' AS sheet,data->>'source' AS source,created_at FROM imported_datasets ORDER BY created_at DESC");return res.json(rows);}
if(req.method==="DELETE"){await db.query("DELETE FROM imported_datasets WHERE id=$1",[req.body.id]);return res.json({ok:true});}
const d=req.body;if(!d||typeof d.name!=="string"||!Array.isArray(d.rows)||!Array.isArray(d.headers)||JSON.stringify(d).length>1800000)return res.status(400).json({error:"数据无效或超过 1.8 MB，请拆分后存档"});
const {rows}=await db.query("INSERT INTO imported_datasets(data) VALUES($1::jsonb) RETURNING id",[JSON.stringify(d)]);return res.json({id:rows[0].id});
}
