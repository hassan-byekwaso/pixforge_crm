import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Conversation, Message } from '../models/Conversation.js';
import { Customer } from '../models/Customer.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import { z } from 'zod';

const idSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const conversationCreateSchema = z.object({ channel: z.enum(['Website','Gmail','WhatsApp','Facebook','Instagram','TikTok','X','Manual']), subject: z.string().trim().min(1).max(200), customer: idSchema.optional(), lead: idSchema.optional(), assignedPerson: idSchema.optional() });
const conversationUpdateSchema = z.object({ status: z.enum(['Open','Pending','Resolved']).optional(), assignedPerson: idSchema.optional() });
const messageCreateSchema = z.object({ text: z.string().trim().min(1).max(10000), idempotencyKey: z.string().trim().min(1).max(160).optional() });

export const inboxRoutes=Router();inboxRoutes.use(requireAuth);

inboxRoutes.get('/conversations',async(req,res)=>{
 const status=typeof req.query.status==='string'?req.query.status:undefined;
 const channel=typeof req.query.channel==='string'?req.query.channel:undefined;
 const search=typeof req.query.search==='string'?req.query.search.trim():'';
 const filter:Record<string,unknown>={};
 if(status&&['Open','Pending','Resolved'].includes(status))filter.status=status;
 if(channel&&['Website','Gmail','WhatsApp','Facebook','Instagram','TikTok','X','Manual'].includes(channel))filter.channel=channel;
 if(search)filter.$text={$search:search};
 const page=Math.max(1,Number(req.query.page??1));const limit=Math.min(100,Math.max(1,Number(req.query.limit??20)));
 const[items,total]=await Promise.all([Conversation.find(filter).populate('customer','fullName companyName email phone').populate('lead','fullName email phone').populate('assignedPerson','name email').sort({lastMessageAt:-1,updatedAt:-1}).skip((page-1)*limit).limit(limit),Conversation.countDocuments(filter)]);
 res.json({success:true,data:items,meta:{page,limit,total,pages:Math.ceil(total/limit)}});
});

inboxRoutes.post('/conversations',async(req,res)=>{
 const input=conversationCreateSchema.parse(req.body);
 if(input.customer&&!(await Customer.exists({_id:input.customer})))throw new AppError(404,'Customer not found','CUSTOMER_NOT_FOUND');
 if(input.assignedPerson&&!(await User.exists({_id:input.assignedPerson,isActive:true})))throw new AppError(404,'Assigned person not found','ASSIGNED_PERSON_NOT_FOUND');
 const item=await Conversation.create({...input,unread:0,lastMessageAt:new Date()});
 res.status(201).json({success:true,data:item});
});

inboxRoutes.get('/conversations/:id',async(req,res)=>{
 const id=idSchema.parse(req.params.id);const item=await Conversation.findById(id).populate('customer','fullName companyName email phone location country').populate('lead','fullName email phone').populate('assignedPerson','name email');if(!item)throw new AppError(404,'Conversation not found','CONVERSATION_NOT_FOUND');
 const messages=await Message.find({conversation:item.id}).sort({createdAt:1}).limit(500);
 res.json({success:true,data:{conversation:item,messages}});
});

inboxRoutes.put('/conversations/:id',async(req,res)=>{
 const id=idSchema.parse(req.params.id);const input=conversationUpdateSchema.parse(req.body);if(input.assignedPerson&&!(await User.exists({_id:input.assignedPerson,isActive:true})))throw new AppError(404,'Assigned person not found','ASSIGNED_PERSON_NOT_FOUND');
 const item=await Conversation.findByIdAndUpdate(id,input,{returnDocument:'after',runValidators:true}).populate('customer','fullName companyName email phone').populate('assignedPerson','name email');if(!item)throw new AppError(404,'Conversation not found','CONVERSATION_NOT_FOUND');res.json({success:true,data:item});
});

inboxRoutes.post('/conversations/:id/read',async(req,res)=>{
 const id=idSchema.parse(req.params.id);const item=await Conversation.findByIdAndUpdate(id,{unread:0},{returnDocument:'after'});if(!item)throw new AppError(404,'Conversation not found','CONVERSATION_NOT_FOUND');res.json({success:true,data:item});
});

inboxRoutes.post('/conversations/:id/messages',async(req,res)=>{
 const id=idSchema.parse(req.params.id);const input=messageCreateSchema.parse(req.body);const conversation=await Conversation.findById(id);if(!conversation)throw new AppError(404,'Conversation not found','CONVERSATION_NOT_FOUND');
 if(input.idempotencyKey){const existing=await Message.findOne({idempotencyKey:input.idempotencyKey});if(existing)return res.status(200).json({success:true,data:existing})}
 const message=await Message.create({conversation:conversation.id,direction:'outbound',channel:conversation.channel,sender:req.auth!.sub,text:input.text,status:'Draft',idempotencyKey:input.idempotencyKey});conversation.lastMessageAt=new Date();conversation.unread=0;await conversation.save();res.status(201).json({success:true,data:message});
});
