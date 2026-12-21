import{Router}from'express';import{requireAuth}from'../middleware/auth.js';import{Customer}from'../models/Customer.js';import{Lead}from'../models/Lead.js';import{FollowUp}from'../models/FollowUp.js';import{Project}from'../models/Project.js';import{Task}from'../models/Task.js';import{Quotation}from'../models/Quotation.js';
export const reportRoutes=Router();
function csvCell(value:unknown){let text=String(value??'');if(/^[=+\-@]/.test(text))text=`'${text}`;return `"${text.replaceAll('"','""')}"`}
reportRoutes.use(requireAuth);
reportRoutes.get('/summary',async(req,res)=>{
 const dateFilter:Record<string,unknown>={};
 if(typeof req.query.dateFrom==='string')dateFilter.$gte=new Date(req.query.dateFrom); 
 if(typeof req.query.dateTo==='string')dateFilter.$lte=new Date(req.query.dateTo);
 const createdAt=Object.keys(dateFilter).length?{createdAt:dateFilter}:{};
 const[customers,leads,followUps,projects,tasks,quotations]=await Promise.all([Customer.countDocuments(createdAt),Lead.countDocuments(createdAt),FollowUp.countDocuments(createdAt),Project.countDocuments({...createdAt,archived:false}),Task.countDocuments(createdAt),Quotation.countDocuments(createdAt)]);
 res.json({success:true,data:{customers,leads,followUps,projects,tasks,quotations,generatedAt:new Date().toISOString(),dateFrom:typeof req.query.dateFrom==='string'?req.query.dateFrom:null,dateTo:typeof req.query.dateTo==='string'?req.query.dateTo:null}})
});
reportRoutes.get('/csv/:type',async(req,res)=>{
 const type=req.params.type;let rows:string[][]=[];
 if(type==='customers'){const data=await Customer.find().select('fullName email phone country status').lean();rows=[['Name','Email','Phone','Country','Status'],...data.map(r=>[r.fullName,r.email||'',r.phone||'',r.country,r.status])]}
 else if(type==='leads'){const data=await Lead.find().select('fullName email phone status estimatedBudgetKes').lean();rows=[['Name','Email','Phone','Status','Estimated Budget KES'],...data.map(r=>[r.fullName,r.email||'',r.phone||'',r.status,String(r.estimatedBudgetKes??0)])]}
 else if(type==='projects'){const data=await Project.find({archived:false}).select('projectName status priority progress expectedCompletionDate').lean();rows=[['Project','Status','Priority','Progress','Expected Completion'],...data.map(r=>[r.projectName,r.status,r.priority,String(r.progress),r.expectedCompletionDate?.toISOString()||''])]}
 else if(type==='tasks'){const data=await Task.find().select('title status priority dueAt completionDate').lean();rows=[['Title','Status','Priority','Due','Completed'],...data.map(r=>[r.title,r.status,r.priority,r.dueAt?.toISOString()||'',r.completionDate?.toISOString()||''])]}
 else if(type==='quotations'){const data=await Quotation.find().select('reference status subtotal taxAmount total expiryDate').lean();rows=[['Reference','Status','Subtotal','Tax','Total','Expiry'],...data.map(r=>[r.reference,r.status,String(r.subtotal),String(r.taxAmount),String(r.total),r.expiryDate.toISOString()])]}
 else return res.status(400).json({success:false,error:{code:'REPORT_TYPE_UNSUPPORTED',message:'Supported CSV reports: customers, leads, projects, tasks, quotations'}});
 const csv=rows.map(row=>row.map(csvCell).join(',')).join('\n');res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition',`attachment; filename="pixforge-${type}-report.csv"`);res.send(csv)
});
