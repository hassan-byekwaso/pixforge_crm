import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { ActivityLog } from './models/ActivityLog.js';
import { BusinessSettings } from './models/BusinessSettings.js';
import { Customer } from './models/Customer.js';
import { FollowUp } from './models/FollowUp.js';
import { Lead } from './models/Lead.js';
import { Project } from './models/Project.js';
import { Task } from './models/Task.js';
import { Quotation } from './models/Quotation.js';
import { Conversation, Message } from './models/Conversation.js';
import { AiDraft } from './models/AiDraft.js';
import { Job } from './models/Job.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';

const acceptanceDatabasePattern = /^pixforge_accept_[a-f0-9]{22}$/;
const runIntegrationTests = process.env.RUN_DB_INTEGRATION_TESTS === '1';
const integrationDescribe = runIntegrationTests ? describe : describe.skip;
const adminEmail = process.env.ACCEPTANCE_ADMIN_EMAIL;
const adminPassword = process.env.ACCEPTANCE_ADMIN_PASSWORD;
const authenticatedSession = request.agent(app);

integrationDescribe('MongoDB-backed Milestone 1 acceptance', () => {
  beforeAll(async () => {
    if (!env.MONGODB_URI || !env.JWT_SECRET) throw new Error('Acceptance tests require configured database and auth settings.');
    const databaseName = decodeURIComponent(new URL(env.MONGODB_URI).pathname.slice(1));
    if (!acceptanceDatabasePattern.test(databaseName)) throw new Error('Refusing to run integration tests outside an isolated acceptance database.');
    if (!adminEmail || !adminPassword) throw new Error('Acceptance administrator credentials are required.');

    await connectDatabase();
    expect(mongoose.connection.name).toBe(databaseName);
    await Promise.all([ActivityLog.init(), BusinessSettings.init(), Customer.init(), FollowUp.init(), Lead.init(), Project.init(), Task.init(), Quotation.init(), Conversation.init(), Message.init(), AiDraft.init(), Job.init(), Notification.init(), User.init()]);
    expect(await User.countDocuments({ role: 'administrator' })).toBe(1);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && acceptanceDatabasePattern.test(mongoose.connection.name)) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDatabase();
  });

  it('protects every private auth, dashboard, customer, and settings route', async () => {
    const customerId = new mongoose.Types.ObjectId().toString();
    const privateRequests = [
      request(app).post('/api/auth/logout'),
      request(app).get('/api/auth/me'),
      request(app).post('/api/auth/change-password').send({ currentPassword: 'CurrentPassword123', newPassword: 'NewPassword1234' }),
      request(app).get('/api/dashboard'),
      request(app).get('/api/customers'),
      request(app).post('/api/customers').send({ fullName: 'Private' }),
      request(app).get(`/api/customers/${customerId}`),
      request(app).put(`/api/customers/${customerId}`).send({ fullName: 'Private' }),
      request(app).delete(`/api/customers/${customerId}`),
      request(app).get('/api/follow-ups'),
      request(app).post('/api/follow-ups').send({}),
      request(app).get(`/api/follow-ups/${customerId}`),
      request(app).put(`/api/follow-ups/${customerId}`).send({}),
      request(app).post(`/api/follow-ups/${customerId}/reschedule`).send({}),
      request(app).post(`/api/follow-ups/${customerId}/complete`).send({}),
      request(app).post(`/api/follow-ups/${customerId}/cancel`).send({}),
      request(app).get('/api/notifications'),
      request(app).post(`/api/notifications/${customerId}/read`),
      request(app).get('/api/leads'),
      request(app).post('/api/leads').send({ fullName: 'Private' }),
      request(app).get(`/api/leads/${customerId}`),
      request(app).put(`/api/leads/${customerId}`).send({ fullName: 'Private' }),
      request(app).delete(`/api/leads/${customerId}`),
      request(app).post(`/api/leads/${customerId}/convert`).send({ createCustomer: true }),
      request(app).get('/api/settings'),
      request(app).put('/api/settings').send({ businessName: 'Private' }),
    ];

    for (const response of await Promise.all(privateRequests)) expect(response.status).toBe(401);
    await request(app).get('/api/customers/not-an-object-id').set('Cookie', 'auth_token=invalid').expect(401);
  });

  it('validates login, authenticates the bootstrapped administrator, and supports logout', async () => {
    await request(app).post('/api/auth/login').send({ email: 'not-an-email', password: 'short' }).expect(400);
    await request(app).post('/api/auth/login').send({ email: adminEmail, password: 'incorrect-password' }).expect(401);

    const login = await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);
    expect(login.body.data).toMatchObject({ email: adminEmail, role: 'administrator' });
    expect(login.headers['set-cookie']?.some((cookie: string) => cookie.startsWith('auth_token=') && /HttpOnly/i.test(cookie))).toBe(true);

    const currentUser = await authenticatedSession.get('/api/auth/me').expect(200);
    expect(currentUser.body.data.email).toBe(adminEmail);
    await authenticatedSession.post('/api/auth/change-password')
      .send({ currentPassword: 'incorrect-password', newPassword: 'NewAcceptancePass123!' })
      .expect(400);
    await authenticatedSession.post('/api/auth/logout').expect(200);
    await authenticatedSession.get('/api/auth/me').expect(401);
  });

  it('validates settings and customer CRUD, then reports database-backed dashboard statistics', async () => {
    await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);

    const settings = await authenticatedSession.get('/api/settings').expect(200);
    expect(settings.body.data.key).toBe('primary');
    const updatedSettings = await authenticatedSession.put('/api/settings').send({
      businessName: 'Acceptance Business', tagline: 'Test settings', email: 'acceptance@example.invalid',
      phone: '1234567890', internationalPhone: '+1234567890', website: 'https://example.invalid',
      address: 'Test address', country: 'Testland', currency: 'USD', timezone: 'UTC',
    }).expect(200);
    expect(updatedSettings.body.data.businessName).toBe('Acceptance Business');
    await authenticatedSession.put('/api/settings').send({ businessName: '' }).expect(400);

    await authenticatedSession.post('/api/customers').send({ fullName: '', email: 'bad-email' }).expect(400);
    const customerEmail = `customer.${mongoose.connection.name.slice(-22)}@example.invalid`;
    const created = await authenticatedSession.post('/api/customers').send({
      fullName: '  Acceptance Customer  ', email: customerEmail.toUpperCase(), country: 'Kenya', status: 'Active',
    }).expect(201);
    const customerId = created.body.data._id as string;
    expect(created.body.data.fullName).toBe('Acceptance Customer');
    expect(created.body.data.email).toBe(customerEmail);

    const fetched = await authenticatedSession.get(`/api/customers/${customerId}`).expect(200);
    expect(fetched.body.data._id).toBe(customerId);
    const listed = await authenticatedSession.get('/api/customers?limit=10').expect(200);
    expect(listed.body.meta.total).toBe(1);
    expect(listed.body.data[0]._id).toBe(customerId);

    const initialDashboard = await authenticatedSession.get('/api/dashboard').expect(200);
    expect(initialDashboard.body.data).toMatchObject({ totalCustomers: 1, activeCustomers: 1, newCustomersThisMonth: 1 });
    expect(initialDashboard.body.data.recentCustomers[0]._id).toBe(customerId);

    const updated = await authenticatedSession.put(`/api/customers/${customerId}`).send({
      fullName: 'Acceptance Customer Updated', email: customerEmail, country: 'Kenya', status: 'Inactive',
    }).expect(200);
    expect(updated.body.data.fullName).toBe('Acceptance Customer Updated');
    expect(updated.body.data.status).toBe('Inactive');
    await authenticatedSession.put(`/api/customers/${customerId}`).send({ fullName: '' }).expect(400);

    const filtered = await authenticatedSession.get('/api/customers?status=Inactive').expect(200);
    expect(filtered.body.meta.total).toBe(1);
    const updatedDashboard = await authenticatedSession.get('/api/dashboard').expect(200);
    expect(updatedDashboard.body.data).toMatchObject({ totalCustomers: 1, activeCustomers: 0, newCustomersThisMonth: 1 });

    await authenticatedSession.delete(`/api/customers/${customerId}`).expect(200);
    await authenticatedSession.get(`/api/customers/${customerId}`).expect(404);
    await authenticatedSession.delete(`/api/customers/${customerId}`).expect(404);
    const emptyDashboard = await authenticatedSession.get('/api/dashboard').expect(200);
    expect(emptyDashboard.body.data).toMatchObject({ totalCustomers: 0, activeCustomers: 0, newCustomersThisMonth: 0 });
  }, 30_000);

  it('creates, searches, filters, sorts, paginates, updates and deletes leads with stage history', async () => {
    await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);

    const now = Date.now();
    const leadOneInput = {
      fullName: 'Lead One', companyName: 'Northstar Studio', email: 'lead.one@example.invalid', phone: '+254 712 345 678',
      location: 'Nairobi', source: 'Referral', requestedService: 'Web design', projectDescription: 'Brand identity and website refresh',
      estimatedBudgetKes: 250000, status: 'New', priority: 'High', nextFollowUpAt: new Date(now + 86_400_000).toISOString(),
    };
    const leadTwoInput = {
      fullName: 'Lead Two', email: 'lead.two@example.invalid', source: 'Website', requestedService: 'Search optimization',
      projectDescription: 'Improve organic search ranking', estimatedBudgetKes: 0, status: 'Contacted', priority: 'Low',
      nextFollowUpAt: new Date(now + 172_800_000).toISOString(),
    };
    const leadThreeInput = {
      fullName: 'Lead Three', phone: '+254 700 123 456', source: 'Referral', requestedService: 'Web design',
      projectDescription: 'Portfolio redesign', estimatedBudgetKes: 400000, status: 'New', priority: 'High',
      nextFollowUpAt: new Date(now + 259_200_000).toISOString(),
    };

    await authenticatedSession.post('/api/leads').send({ ...leadOneInput, email: 'invalid' }).expect(400);
    await authenticatedSession.post('/api/leads').send({ ...leadOneInput, estimatedBudgetKes: -1 }).expect(400);
    await authenticatedSession.post('/api/leads').send({ ...leadOneInput, source: 'Search engine' }).expect(400);

    const createdOne = await authenticatedSession.post('/api/leads').send(leadOneInput).expect(201);
    const createdTwo = await authenticatedSession.post('/api/leads').send(leadTwoInput).expect(201);
    const createdThree = await authenticatedSession.post('/api/leads').send(leadThreeInput).expect(201);
    const leadOneId = createdOne.body.data._id as string;
    const leadTwoId = createdTwo.body.data._id as string;
    const leadThreeId = createdThree.body.data._id as string;
    expect(createdOne.body.data).toMatchObject({ fullName: 'Lead One', estimatedBudgetKes: 250000, status: 'New', priority: 'High' });
    expect(createdOne.body.data.stageHistory).toEqual([]);

    const fetched = await authenticatedSession.get(`/api/leads/${leadOneId}`).expect(200);
    expect(fetched.body.data._id).toBe(leadOneId);
    await authenticatedSession.get('/api/leads/not-an-object-id').expect(400);
    await authenticatedSession.get(`/api/leads/${new mongoose.Types.ObjectId()}`).expect(404);

    const search = await authenticatedSession.get('/api/leads').query({ search: 'brand identity' }).expect(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0]._id).toBe(leadOneId);

    const filtered = await authenticatedSession.get('/api/leads').query({
      status: 'New', source: 'Referral', priority: 'High', requestedService: 'Web design',
    }).expect(200);
    expect(filtered.body.meta.total).toBe(2);
    const emptyFilters = await authenticatedSession.get('/api/leads').query({
      search: '', status: '', source: '', priority: '', requestedService: '', limit: 100,
    }).expect(200);
    expect(emptyFilters.body.meta.total).toBe(3);

    const firstPage = await authenticatedSession.get('/api/leads').query({ page: 1, limit: 1, sortBy: 'createdAt', sortOrder: 'asc' }).expect(200);
    expect(firstPage.body.meta).toMatchObject({ page: 1, limit: 1, total: 3, pages: 3 });
    expect(firstPage.body.data).toHaveLength(1);
    const followUpSort = await authenticatedSession.get('/api/leads').query({ sortBy: 'nextFollowUpAt', sortOrder: 'asc' }).expect(200);
    expect(followUpSort.body.data[0]._id).toBe(leadOneId);
    await authenticatedSession.get('/api/leads').query({ page: 0 }).expect(400);
    await authenticatedSession.get('/api/leads').query({ priority: 'Urgent' }).expect(400);

    await authenticatedSession.put(`/api/leads/${leadOneId}`).send({ ...leadOneInput, status: 'Won' }).expect(409);
    const movedToContacted = await authenticatedSession.put(`/api/leads/${leadOneId}`)
      .send({ ...leadOneInput, status: 'Contacted' }).expect(200);
    expect(movedToContacted.body.data.stageHistory).toHaveLength(1);
    expect(movedToContacted.body.data.stageHistory[0]).toMatchObject({ from: 'New', to: 'Contacted' });

    const movedToQualified = await authenticatedSession.put(`/api/leads/${leadOneId}`)
      .send({ ...leadOneInput, status: 'Qualified' }).expect(200);
    expect(movedToQualified.body.data.stageHistory).toHaveLength(2);
    await authenticatedSession.put(`/api/leads/${leadOneId}`)
      .send({ ...leadOneInput, status: 'New' }).expect(409);
    const unchangedStatus = await authenticatedSession.put(`/api/leads/${leadOneId}`)
      .send({ ...leadOneInput, status: 'Qualified' }).expect(200);
    expect(unchangedStatus.body.data.stageHistory).toHaveLength(2);

    await authenticatedSession.delete(`/api/leads/${leadTwoId}`).expect(200);
    await authenticatedSession.get(`/api/leads/${leadTwoId}`).expect(404);
    await authenticatedSession.delete(`/api/leads/${leadThreeId}`).expect(200);
  }, 30_000);

  it('creates and manages follow-ups for leads and customers with lifecycle history', async () => {
    await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);
    const administrator = await authenticatedSession.get('/api/auth/me').expect(200);
    const assignedPerson = administrator.body.data.id as string;

    const lead = await authenticatedSession.post('/api/leads').send({
      fullName: 'Follow-up Lead', email: 'followup.lead@example.invalid', source: 'Referral',
      requestedService: 'Website redesign', estimatedBudgetKes: 150000,
    }).expect(201);
    const customer = await authenticatedSession.post('/api/customers').send({
      fullName: 'Follow-up Customer', email: 'followup.customer@example.invalid', country: 'Kenya',
    }).expect(201);

    const now = Date.now();
    const overdue = await authenticatedSession.post('/api/follow-ups').send({
      targetType: 'Lead', targetId: lead.body.data._id, subject: 'OverdueAlphaUnique proposal call',
      description: 'Discuss the website proposal', dueAt: new Date(now - 86_400_000).toISOString(), assignedPerson,
    }).expect(201);
    const today = await authenticatedSession.post('/api/follow-ups').send({
      targetType: 'Customer', targetId: customer.body.data._id, subject: 'Nairobi customer check-in',
      dueAt: new Date(now + 3_600_000).toISOString(), assignedPerson,
    }).expect(201);
    const upcoming = await authenticatedSession.post('/api/follow-ups').send({
      targetType: 'Lead', targetId: lead.body.data._id, subject: 'Next proposal review',
      dueAt: new Date(now + 172_800_000).toISOString(), assignedPerson,
    }).expect(201);

    expect(overdue.body.data.effectiveStatus).toBe('Overdue');
    expect(overdue.body.data.history).toHaveLength(1);
    expect(overdue.body.data.history[0].action).toBe('created');

    await authenticatedSession.post('/api/follow-ups').send({
      targetType: 'Customer', targetId: new mongoose.Types.ObjectId().toString(), subject: 'Missing target',
      dueAt: new Date(now + 86_400_000).toISOString(), assignedPerson,
    }).expect(404);

    const search = await authenticatedSession.get('/api/follow-ups').query({ search: 'OverdueAlphaUnique' }).expect(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0]._id).toBe(overdue.body.data._id);
    const emptyFilters = await authenticatedSession.get('/api/follow-ups').query({
      search: '', status: '', effectiveStatus: '', targetType: '', targetId: '', assignedPerson: '', dateFrom: '', dateTo: '', limit: 100,
    }).expect(200);
    expect(emptyFilters.body.meta.total).toBe(3);

    const overdueList = await authenticatedSession.get('/api/follow-ups').query({ effectiveStatus: 'Overdue' }).expect(200);
    expect(overdueList.body.data.some((item: { _id: string }) => item._id === overdue.body.data._id)).toBe(true);
    const todayList = await authenticatedSession.get('/api/follow-ups').query({ effectiveStatus: 'Today' }).expect(200);
    expect(todayList.body.data.some((item: { _id: string }) => item._id === today.body.data._id)).toBe(true);
    const upcomingList = await authenticatedSession.get('/api/follow-ups').query({ effectiveStatus: 'Upcoming' }).expect(200);
    expect(upcomingList.body.data.some((item: { _id: string }) => item._id === upcoming.body.data._id)).toBe(true);

    const rescheduled = await authenticatedSession.post(`/api/follow-ups/${upcoming.body.data._id}/reschedule`).send({
      dueAt: new Date(now + 259_200_000).toISOString(), note: 'Customer requested another day',
    }).expect(200);
    expect(rescheduled.body.data.effectiveStatus).toBe('Upcoming');
    expect(rescheduled.body.data.history).toHaveLength(2);
    expect(rescheduled.body.data.history[1].action).toBe('rescheduled');

    const completed = await authenticatedSession.post(`/api/follow-ups/${today.body.data._id}/complete`).send({
      completionNotes: 'Requirements confirmed',
    }).expect(200);
    expect(completed.body.data).toMatchObject({ status: 'Completed', effectiveStatus: 'Completed' });
    await authenticatedSession.post(`/api/follow-ups/${today.body.data._id}/complete`).send({}).expect(409);

    const cancelled = await authenticatedSession.post(`/api/follow-ups/${overdue.body.data._id}/cancel`).send({
      note: 'Lead is no longer reachable',
    }).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'Cancelled', effectiveStatus: 'Cancelled' });
    await authenticatedSession.post(`/api/follow-ups/${overdue.body.data._id}/reschedule`).send({
      dueAt: new Date(now + 86_400_000).toISOString(),
    }).expect(409);

    await authenticatedSession.get(`/api/follow-ups/${upcoming.body.data._id}`).expect(200);
    await authenticatedSession.put(`/api/follow-ups/${upcoming.body.data._id}`).send({
      subject: 'Proposal review rescheduled', assignedPerson,
    }).expect(200);

    const filtered = await authenticatedSession.get('/api/follow-ups').query({
      targetType: 'Lead', status: 'Pending', page: 1, limit: 10,
    }).expect(200);
    expect(filtered.body.meta.limit).toBe(10);
  }, 30_000);

  it('converts won leads safely, detects duplicates, links customers and stays idempotent', async () => {
    await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);

    const notWon = await authenticatedSession.post('/api/leads').send({
      fullName: 'Not Won Lead', email: 'notwon.conversion@example.invalid', source: 'Website', requestedService: 'Branding',
    }).expect(201);
    await authenticatedSession.post(`/api/leads/${notWon.body.data._id}/convert`).send({ createCustomer: true }).expect(409);

    const leadForCreate = await authenticatedSession.post('/api/leads').send({
      fullName: 'Converted Create Lead', email: 'converted.create@example.invalid', phone: '+254711222333',
      location: 'Nairobi', source: 'Referral', requestedService: 'Web development', projectDescription: 'Build a new website',
      country: 'Kenya', status: 'Won', priority: 'High', estimatedBudgetKes: 500000,
    }).expect(201);

    const createResult = await authenticatedSession.post(`/api/leads/${leadForCreate.body.data._id}/convert`).send({ createCustomer: true }).expect(201);
    expect(createResult.body.data).toMatchObject({ conversion: { idempotent: false, mode: 'Created customer' } });
    expect(createResult.body.data.customer.email).toBe('converted.create@example.invalid');
    const createdCustomerId = createResult.body.data.customer._id as string;

    const repeat = await authenticatedSession.post(`/api/leads/${leadForCreate.body.data._id}/convert`).send({ createCustomer: true }).expect(200);
    expect(repeat.body.data.conversion).toMatchObject({ idempotent: true, customerReference: createdCustomerId, mode: 'Created customer' });

    const duplicateLead = await authenticatedSession.post('/api/leads').send({
      fullName: 'Duplicate Match Lead', email: 'converted.create@example.invalid', source: 'Email', requestedService: 'SEO',
      country: 'Kenya', status: 'Won', priority: 'Medium', projectDescription: '',
    }).expect(201);
    await authenticatedSession.post(`/api/leads/${duplicateLead.body.data._id}/convert`).send({ createCustomer: true }).expect(409);

    const leadForLink = await authenticatedSession.post('/api/leads').send({
      fullName: 'Linked Conversion Lead', email: 'linked.conversion@example.invalid', source: 'Direct Contact', requestedService: 'Hosting',
      country: 'Kenya', status: 'Won', priority: 'Low', projectDescription: '',
    }).expect(201);

    const existingCustomer = await authenticatedSession.post('/api/customers').send({
      fullName: 'Existing Converted Customer', email: 'existing.converted@example.invalid', country: 'Kenya',
    }).expect(201);
    const linked = await authenticatedSession.post(`/api/leads/${leadForLink.body.data._id}/convert`).send({
      existingCustomerId: existingCustomer.body.data._id,
    }).expect(201);
    expect(linked.body.data.conversion).toMatchObject({ idempotent: false, mode: 'Linked customer' });
    expect(linked.body.data.customer._id).toBe(existingCustomer.body.data._id);

    await authenticatedSession.post(`/api/leads/${leadForLink.body.data._id}/convert`).send({
      existingCustomerId: existingCustomer.body.data._id,
    }).expect(200);

    const concurrentLead = await authenticatedSession.post('/api/leads').send({
      fullName: 'Concurrent Conversion Lead', email: 'concurrent.conversion@example.invalid', source: 'Referral', requestedService: 'Maintenance',
      country: 'Kenya', status: 'Won', priority: 'Medium', projectDescription: '',
    }).expect(201);

    const concurrent = await Promise.all([
      authenticatedSession.post(`/api/leads/${concurrentLead.body.data._id}/convert`).send({ createCustomer: true }),
      authenticatedSession.post(`/api/leads/${concurrentLead.body.data._id}/convert`).send({ createCustomer: true }),
    ]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([201, 409]);

    await authenticatedSession.post(`/api/leads/${new mongoose.Types.ObjectId()}/convert`).send({ createCustomer: true }).expect(404);
    await authenticatedSession.post(`/api/leads/${leadForCreate.body.data._id}/convert`).send({}).expect(400);
  }, 30_000);

  it('runs a complete cross-module production-readiness workflow', async () => {
    await authenticatedSession.post('/api/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200);
    const administrator = await authenticatedSession.get('/api/auth/me').expect(200);
    const assignedPerson = administrator.body.data.id as string;

    const lead = await authenticatedSession.post('/api/leads').send({
      fullName: 'Production Workflow Lead', email: 'workflow.lead@example.invalid', source: 'Referral',
      requestedService: 'CRM implementation', estimatedBudgetKes: 750000, status: 'Won', priority: 'High',
    }).expect(201);

    const followUp = await authenticatedSession.post('/api/follow-ups').send({
      targetType: 'Lead', targetId: lead.body.data._id, subject: 'Workflow kickoff',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(), assignedPerson,
    }).expect(201);
    await authenticatedSession.post(`/api/follow-ups/${followUp.body.data._id}/complete`).send({ completionNotes: 'Kickoff confirmed' }).expect(200);

    const conversion = await authenticatedSession.post(`/api/leads/${lead.body.data._id}/convert`).send({ createCustomer: true }).expect(201);
    const customerId = conversion.body.data.customer._id as string;

    const project = await authenticatedSession.post('/api/projects').send({
      projectName: 'Production Workflow Project', customer: customerId, serviceCategory: 'CRM implementation',
      status: 'In Progress', priority: 'High', progress: 25,
    }).expect(201);

    const task = await authenticatedSession.post('/api/tasks').send({
      title: 'Configure implementation', customer: customerId, lead: lead.body.data._id,
      project: project.body.data._id, assignedPerson, priority: 'High', status: 'To Do',
      dueAt: new Date(Date.now() + 172_800_000).toISOString(),
    }).expect(201);
    await authenticatedSession.put(`/api/tasks/${task.body.data._id}`).send({ status: 'Completed' }).expect(200);

    const quotation = await authenticatedSession.post('/api/quotations').send({
      customer: customerId, lead: lead.body.data._id, project: project.body.data._id,
      expiryDate: new Date(Date.now() + 604_800_000).toISOString(), serviceDescription: 'CRM implementation services',
      lineItems: [{ description: 'Implementation', quantity: 1, unitPrice: 750000, discount: 0 }],
      taxEnabled: true, taxRate: 16,
    }).expect(201);
    await authenticatedSession.put(`/api/quotations/${quotation.body.data._id}`).send({ status: 'Sent' }).expect(200);
    await authenticatedSession.put(`/api/quotations/${quotation.body.data._id}`).send({ status: 'Accepted' }).expect(200);
    const acceptedQuotation = await authenticatedSession.get(`/api/quotations/${quotation.body.data._id}`).expect(200);
    expect(acceptedQuotation.body.data.history.map((item: { action: string }) => item.action)).toEqual(['created', 'status.Sent', 'status.Accepted']);
    await authenticatedSession.put(`/api/quotations/${quotation.body.data._id}`).send({ status: 'Rejected' }).expect(409);
    await authenticatedSession.put(`/api/quotations/${quotation.body.data._id}`).send({ serviceDescription: 'Changed accepted quote' }).expect(409);
    await authenticatedSession.delete(`/api/quotations/${quotation.body.data._id}`).expect(409);

    const draftQuotation = await authenticatedSession.post('/api/quotations').send({
      customer: customerId, expiryDate: new Date(Date.now() + 604_800_000).toISOString(),
      serviceDescription: 'Draft quotation for edit test',
      lineItems: [{ description: 'Initial line', quantity: 1, unitPrice: 100, discount: 0 }],
    }).expect(201);
    const updatedDraft = await authenticatedSession.put(`/api/quotations/${draftQuotation.body.data._id}`).send({
      serviceDescription: 'Updated draft quotation',
      lineItems: [{ description: 'Updated line', quantity: 2, unitPrice: 150, discount: 10 }],
      taxEnabled: true, taxRate: 16,
    }).expect(200);
    expect(updatedDraft.body.data).toMatchObject({
      serviceDescription: 'Updated draft quotation', subtotal: 270, taxAmount: 43.2, total: 313.2,
    });
    expect(updatedDraft.body.data.history.map((item: { action: string }) => item.action)).toEqual(['created', 'updated']);
    await authenticatedSession.delete(`/api/quotations/${draftQuotation.body.data._id}`).expect(200);
    await authenticatedSession.get(`/api/quotations/${draftQuotation.body.data._id}`).expect(404);
    expect(await ActivityLog.exists({ action: 'quotation.deleted', entityId: new mongoose.Types.ObjectId(draftQuotation.body.data._id) })).toBeTruthy();

    const csvCustomer = await authenticatedSession.post('/api/customers').send({
      fullName: 'CSV Cafe Acceptance', companyName: 'Café Studio', country: 'Kenya',
    }).expect(201);
    expect(csvCustomer.body.data.fullName).toBe('CSV Cafe Acceptance');

    const csvExports = [
      { type: 'customers', header: '"Name","Email","Phone","Country","Status"', value: 'Café Studio' },
      { type: 'leads', header: '"Name","Email","Phone","Status","Estimated Budget KES"', value: 'Production Workflow Lead' },
      { type: 'projects', header: '"Project","Status","Priority","Progress","Expected Completion"', value: 'Production Workflow Project' },
      { type: 'tasks', header: '"Title","Status","Priority","Due","Completed"', value: 'Configure implementation' },
      { type: 'quotations', header: '"Reference","Status","Subtotal","Tax","Total","Expiry"', value: quotation.body.data.reference as string },
    ];
    for (const csvExport of csvExports) {
      const response = await authenticatedSession.get(`/api/reports/csv/${csvExport.type}`).expect(200);
      expect(response.headers['content-type']).toMatch(/text\/csv;\s*charset=utf-8/i);
      expect(response.headers['content-disposition']).toBe(`attachment; filename="pixforge-${csvExport.type}-report.csv"`);
      expect(response.text.split(/\r?\n/, 1)[0]).toBe(csvExport.header);
      expect(response.text).toContain(csvExport.value);
    }

    const conversation = await authenticatedSession.post('/api/inbox/conversations').send({
      channel: 'Website', subject: 'CRM implementation enquiry', customer: customerId,
      assignedPerson,
    }).expect(201);
    await authenticatedSession.post(`/api/inbox/conversations/${conversation.body.data._id}/messages`).send({
      text: 'Please send implementation details.', idempotencyKey: `workflow-${conversation.body.data._id}`,
    }).expect(201);

    const aiDraft = await authenticatedSession.post('/api/ai/generate').send({
      conversation: conversation.body.data._id,
      text: 'Client requested implementation scope and KES pricing information.', kind: 'reply',
    }).expect(201);
    await authenticatedSession.post(`/api/ai/drafts/${aiDraft.body.data._id}/approve`).expect(200);

    await authenticatedSession.post('/api/jobs/schedule').send({
      type: 'notification', dedupeKey: `workflow-notification-${conversation.body.data._id}`,
      runAt: new Date(Date.now() - 1000).toISOString(), recipient: assignedPerson,
      payload: { recipient: assignedPerson, title: 'Workflow complete', message: 'Cross-module workflow notification' },
    }).expect(201);
    await authenticatedSession.post('/api/jobs/process').expect(200);

    const notificationList = await authenticatedSession.get('/api/notifications').expect(200);
    const notification = notificationList.body.data.find((item: { title: string }) => item.title === 'Workflow complete');
    expect(notification).toMatchObject({ type: 'notification', message: 'Cross-module workflow notification', read: false });
    expect(notification.createdAt).toBeTruthy();
    const markedRead = await authenticatedSession.post(`/api/notifications/${notification._id}/read`).expect(200);
    expect(markedRead.body.data.read).toBe(true);
    const unreadNotifications = await authenticatedSession.get('/api/notifications').query({ read: false }).expect(200);
    expect(unreadNotifications.body.data.some((item: { _id: string }) => item._id === notification._id)).toBe(false);
    const readNotifications = await authenticatedSession.get('/api/notifications').query({ read: true }).expect(200);
    expect(readNotifications.body.data.some((item: { _id: string }) => item._id === notification._id)).toBe(true);

    const reports = await authenticatedSession.get('/api/reports/summary').expect(200);
    expect(reports.body.data.customers).toBeGreaterThanOrEqual(1);
    expect(reports.body.data.leads).toBeGreaterThanOrEqual(1);
    expect(reports.body.data.projects).toBeGreaterThanOrEqual(1);
    expect(reports.body.data.tasks).toBeGreaterThanOrEqual(1);
    expect(reports.body.data.quotations).toBeGreaterThanOrEqual(1);
  }, 60_000);
});