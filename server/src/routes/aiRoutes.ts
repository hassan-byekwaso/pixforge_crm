import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { AiDraft } from '../models/AiDraft.js';
import { AppError } from '../utils/errors.js';

const generateSchema=z.object({conversation:z.string().regex(/^[a-f\d]{24}$/i).optional(),text:z.string().trim().min(1).max(20000),kind:z.enum(['summary','reply'])});
const editSchema=z.object({content:z.string().trim().min(1).max(20000)});

export const aiRoutes=Router();aiRoutes.use(requireAuth);

aiRoutes.post('/generate',async(req,res)=>{
 const input=generateSchema.parse(req.body);
 const provider=process.env.AI_PROVIDER?.trim()||'not-configured';
 const content=input.kind==='summary'
  ?`Summary (fallback; external AI provider not configured):\n${input.text.length>800?`${input.text.slice(0,800)}…`:input.text}`
  :`Draft response (requires administrator approval):\n\nThank you for contacting PixForge Technologies. We have recorded your enquiry and will confirm scope, timeline and any KES pricing after review.\n\nDesign. Develop. Deliver.`;
 const draft=await AiDraft.create({conversation:input.conversation,kind:input.kind,sourceText:input.text,content,provider,status:'Generated'});
 await ActivityLog.create({actor:req.auth!.sub,action:'ai.generated',entityType:'AiDraft',entityId:draft.id,metadata:{kind:draft.kind,provider,status:draft.status}});
 res.status(201).json({success:true,data:draft});
});

aiRoutes.post('/draft',async(req,res)=>{
 const input=generateSchema.pick({conversation:true,text:true}).parse({...req.body,kind:'reply'});
 const provider=process.env.AI_PROVIDER?.trim()||'not-configured';
 const content=`Draft response (requires administrator approval):\n\nThank you for contacting PixForge Technologies. We have recorded your enquiry and will confirm scope, timeline and any KES pricing after review.\n\nDesign. Develop. Deliver.`;
 const draft=await AiDraft.create({conversation:input.conversation,kind:'reply',sourceText:input.text,content,provider,status:'Generated'});
 await ActivityLog.create({actor:req.auth!.sub,action:'ai.draft.created',entityType:'AiDraft',entityId:draft.id,metadata:{provider,status:'Generated'}});
 res.status(201).json({success:true,data:draft});
});

aiRoutes.get('/drafts',async(req,res)=>{const conversation=typeof req.query.conversation==='string'?req.query.conversation:undefined;if(conversation&&!/^[a-f\d]{24}$/i.test(conversation))throw new AppError(400,'Invalid conversation ID','VALIDATION_ERROR');const filter:Record<string,unknown>=conversation?{conversation}:{};const items=await AiDraft.find(filter).sort({createdAt:-1}).limit(100);res.json({success:true,data:items})});

aiRoutes.put('/drafts/:id',async(req,res)=>{const id=req.params.id;if(!/^[a-f\d]{24}$/i.test(id))throw new AppError(400,'Invalid draft ID','VALIDATION_ERROR');const input=editSchema.parse(req.body);const draft=await AiDraft.findById(id);if(!draft)throw new AppError(404,'AI draft not found','AI_DRAFT_NOT_FOUND');if(draft.status!=='Generated')throw new AppError(409,'Only generated drafts can be edited','AI_DRAFT_FINALIZED');draft.content=input.content;await draft.save();await ActivityLog.create({actor:req.auth!.sub,action:'ai.draft.edited',entityType:'AiDraft',entityId:draft.id});res.json({success:true,data:draft})});

aiRoutes.post('/drafts/:id/approve',async(req,res)=>{const id=req.params.id;if(!/^[a-f\d]{24}$/i.test(id))throw new AppError(400,'Invalid draft ID','VALIDATION_ERROR');const draft=await AiDraft.findById(id);if(!draft)throw new AppError(404,'AI draft not found','AI_DRAFT_NOT_FOUND');if(draft.status==='Approved')return res.json({success:true,data:draft});if(draft.status==='Rejected')throw new AppError(409,'Rejected drafts cannot be approved','AI_DRAFT_REJECTED');draft.status='Approved';draft.approvedBy=req.auth!.sub as never;draft.approvedAt=new Date();await draft.save();await ActivityLog.create({actor:req.auth!.sub,action:'ai.draft.approved',entityType:'AiDraft',entityId:draft.id});res.json({success:true,data:draft})});

aiRoutes.post('/drafts/:id/reject',async(req,res)=>{const id=req.params.id;if(!/^[a-f\d]{24}$/i.test(id))throw new AppError(400,'Invalid draft ID','VALIDATION_ERROR');const draft=await AiDraft.findById(id);if(!draft)throw new AppError(404,'AI draft not found','AI_DRAFT_NOT_FOUND');if(draft.status==='Approved')throw new AppError(409,'Approved drafts cannot be rejected','AI_DRAFT_APPROVED');draft.status='Rejected';draft.rejectedBy=req.auth!.sub as never;draft.rejectedAt=new Date();await draft.save();await ActivityLog.create({actor:req.auth!.sub,action:'ai.draft.rejected',entityType:'AiDraft',entityId:draft.id});res.json({success:true,data:draft})});