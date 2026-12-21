import {Router} from 'express';
import {requireAuth} from '../middleware/auth.js';
import {listProjects,getProject,createProject,updateProject,archiveProject} from '../controllers/projectController.js';
export const projectRoutes=Router();projectRoutes.use(requireAuth);projectRoutes.get('/',listProjects);projectRoutes.post('/',createProject);projectRoutes.get('/:id',getProject);projectRoutes.put('/:id',updateProject);projectRoutes.post('/:id/archive',archiveProject);
