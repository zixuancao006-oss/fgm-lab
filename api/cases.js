import {db} from "hatchable";
export const access="member";
export const methods=["GET","POST","DELETE"];
export default async function(req,res){
if(req.method==="GET"){const {rows}=await db.query("SELECT id,data,updated_at FROM cases ORDER BY updated_at DESC");return res.json(rows);}
if(req.method==="DELETE"){await db.query("DELETE FROM cases WHERE id=$1",[req.body.id]);return res.json({ok:true});}
const d=req.body.data;if(!d||typeof d.name!=="string"||!d.name.trim()||JSON.stringify(d).length>100000)return res.status(400).json({error:"工况数据无效"});
const {rows}=req.body.id?await db.query("UPDATE cases SET data=$1::jsonb,updated_at=now() WHERE id=$2 RETURNING id",[JSON.stringify(d),req.body.id]):await db.query("INSERT INTO cases(data) VALUES($1::jsonb) RETURNING id",[JSON.stringify(d)]);return res.json({id:rows[0]?.id});
}
