import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { requireAuth } from '../middleware/auth.js';
import { IntegrationAccount, OAuthState, WebhookEvent } from '../models/Integration.js';
import { encryptSecret } from '../utils/encryption.js';
import { AppError } from '../utils/errors.js';

export const integrationRoutes=Router();
const providers=['Gmail','WhatsApp','Facebook','Instagram'] as const;

integrationRoutes.get('/providers',requireAuth,async(_req,res)=>{
 const accounts=await IntegrationAccount.find().sort({provider:1});
 res.json({success:true,data:providers.map(provider=>{const account=accounts.find(item=>item.provider===provider);return{provider,status:account?.status||'Awaiting authorization',configured:Boolean(account?.encryptedToken),liveEnabled:false,accountLabel:account?.accountLabel||null}})});
});

integrationRoutes.post('/accounts',requireAuth,async(req,res)=>{
 const provider=req.body.provider;const accountLabel=typeof req.body.accountLabel==='string'?req.body.accountLabel.trim():'';const token=typeof req.body.token==='string'?req.body.token:'';
 if(!providers.includes(provider)||accountLabel.length===0)throw new AppError(400,'Invalid integration account','VALIDATION_ERROR');
 if(!token)throw new AppError(400,'Authorization token is required','INTEGRATION_TOKEN_REQUIRED');
 if(!process.env.INTEGRATION_ENCRYPTION_KEY||process.env.INTEGRATION_ENCRYPTION_KEY.length<32)throw new AppError(503,'Integration encryption key is not configured','INTEGRATION_NOT_CONFIGURED');
 const encryptedToken=encryptSecret(token);if(!encryptedToken)throw new AppError(503,'Integration encryption is unavailable','INTEGRATION_NOT_CONFIGURED');
 const account=await IntegrationAccount.findOneAndUpdate({provider,accountLabel},{provider,accountLabel,encryptedToken,tokenUpdatedAt:new Date(),status:'Configured'},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true});
 res.status(201).json({success:true,data:{id:account.id,provider:account.provider,status:account.status,accountLabel:account.accountLabel,liveEnabled:false}});
});

integrationRoutes.post('/oauth/start',requireAuth,async(req,res)=>{
 const provider=req.body.provider;if(!providers.includes(provider))throw new AppError(400,'Invalid provider','VALIDATION_ERROR');
 const state=randomBytes(32).toString('hex');await OAuthState.create({provider,state,expiresAt:new Date(Date.now()+10*60*1000),consumed:false});
 res.status(201).json({success:true,data:{provider,state,authorizationUrl:null,liveEnabled:false,message:'Configure the official provider OAuth application before authorization'}});
});

integrationRoutes.post('/webhooks/:provider',async(req,res)=>{
 const provider=req.params.provider;if(!['Gmail','WhatsApp','Facebook','Instagram'].includes(provider))throw new AppError(404,'Webhook provider not supported','WEBHOOK_PROVIDER_NOT_FOUND');
 const secretKey=process.env[`WEBHOOK_SECRET_${provider.toUpperCase().replace(' ','_')}`];
 const received=typeof req.get('x-pixforge-signature')==='string'?req.get('x-pixforge-signature')||'':'';
 if(!secretKey||!received)throw new AppError(401,'Webhook signature is not configured','WEBHOOK_SIGNATURE_REQUIRED');
 const payload=typeof req.body==='object'?req.body:{};const canonical=JSON.stringify(payload);const {hmacSha256,hmacEqualHex}=await import('../utils/encryption.js');const expected=hmacSha256(secretKey,canonical);if(!hmacEqualHex(expected,received.toLowerCase()))throw new AppError(401,'Webhook signature is invalid','WEBHOOK_SIGNATURE_INVALID');
 const eventId=typeof payload.eventId==='string'?payload.eventId:typeof payload.id==='string'?payload.id:'';if(!eventId)throw new AppError(400,'Webhook event ID is required','WEBHOOK_EVENT_ID_REQUIRED');
 const existing=await WebhookEvent.findOne({provider,eventId});if(existing)return res.status(200).json({success:true,data:{deduplicated:true,processed:existing.processed}});
 const event=await WebhookEvent.create({provider,eventId,signatureValid:true,processed:false,attempts:0,payload});
 res.status(202).json({success:true,data:{eventId:event.eventId,queued:false,processed:false,message:'Webhook accepted for manual/provider queue processing'}});
});

integrationRoutes.get('/oauth/callback',async(req,res)=>{
 const provider=req.query.provider as typeof providers[number]|undefined;const state=typeof req.query.state==='string'?req.query.state:'';const code=typeof req.query.code==='string'?req.query.code:'';
 if(!providers.includes(provider as never)||!state||!code)throw new AppError(400,'Invalid OAuth callback','OAUTH_CALLBACK_INVALID');
 const record=await OAuthState.findOne({provider,state,consumed:false,expiresAt:{$gt:new Date()}});if(!record)throw new AppError(400,'OAuth state is missing or expired','OAUTH_STATE_INVALID');
 record.consumed=true;await record.save();
 res.json({success:false,error:{code:'OAUTH_CREDENTIALS_REQUIRED',message:'OAuth callback validated, but live token exchange requires official provider credentials'}});
});
