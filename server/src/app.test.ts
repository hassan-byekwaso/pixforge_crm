import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './app.js';
import { customerSchema } from './validators/customer.js';
import { convertLeadSchema, createLeadSchema, leadQuerySchema, updateLeadSchema } from './validators/lead.js';
import { createFollowUpSchema, followUpQuerySchema, rescheduleFollowUpSchema } from './validators/followUp.js';
import { createQuotationSchema, updateQuotationSchema } from './validators/quotation.js';
import { createTaskSchema, taskQuerySchema } from './validators/task.js';
import { effectiveStatus, nairobiTodayBounds } from './controllers/followUpController.js';
import { FollowUp } from './models/FollowUp.js';
import { Customer } from './models/Customer.js';

describe('PixForge CRM API foundation', () => {
  it('reports service health without a database connection', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it('requires authentication for every leads endpoint', async () => {
    const leadId = '507f1f77bcf86cd799439011';
    const responses = await Promise.all([
      request(app).get('/api/leads'),
      request(app).post('/api/leads').send({}),
      request(app).get(`/api/leads/${leadId}`),
      request(app).put(`/api/leads/${leadId}`).send({}),
      request(app).delete(`/api/leads/${leadId}`),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
  });

  it('validates task links and Nairobi effective filters', () => {
    const id = '507f1f77bcf86cd799439011';
    expect(createTaskSchema.parse({ title: 'Call customer', customer: id, priority: 'High', status: 'To Do' }).title).toBe('Call customer');
    expect(() => createTaskSchema.parse({ title: '', customer: 'bad' })).toThrow();
    expect(taskQuerySchema.parse({ effectiveStatus: 'Overdue' }).effectiveStatus).toBe('Overdue');
  });

  it('validates KES quotation line items and status updates', () => {
    const customerId = '507f1f77bcf86cd799439011';
    const quotation = createQuotationSchema.parse({
      customer: customerId,
      expiryDate: '2027-01-01T00:00:00.000Z',
      serviceDescription: 'Website design',
      lineItems: [{ description: 'Design', quantity: 2, unitPrice: 25000, discount: 10 }],
      taxEnabled: true,
      taxRate: 16,
    });
    expect(quotation.taxEnabled).toBe(true);
    expect(() => createQuotationSchema.parse({ customer: customerId, expiryDate: '2027-01-01', serviceDescription: '', lineItems: [] })).toThrow();
    expect(updateQuotationSchema.parse({ status: 'Sent' }).status).toBe('Sent');
  });

  it('validates lead conversion targets', () => {
    const id = '507f1f77bcf86cd799439011';
    expect(convertLeadSchema.parse({ existingCustomerId: id }).existingCustomerId).toBe(id);
    expect(convertLeadSchema.parse({ createCustomer: true }).createCustomer).toBe(true);
    expect(() => convertLeadSchema.parse({ existingCustomerId: 'bad' })).toThrow();
    expect(() => convertLeadSchema.parse({ createCustomer: true, existingCustomerId: id })).toThrow();
  });

  it('requires authentication for lead conversion', async () => {
    const response = await request(app).post('/api/leads/507f1f77bcf86cd799439011/convert').send({ createCustomer: true });
    expect(response.status).toBe(401);
  });

  it('requires authentication for notification listing and read updates', async () => {
    const id = '507f1f77bcf86cd799439011';
    const [list, markRead] = await Promise.all([
      request(app).get('/api/notifications'),
      request(app).post(`/api/notifications/${id}/read`),
    ]);
    expect(list.status).toBe(401);
    expect(markRead.status).toBe(401);
  });

  it('requires authentication for every follow-up endpoint', async () => {
    const id = '507f1f77bcf86cd799439011';
    const responses = await Promise.all([
      request(app).get('/api/follow-ups'),
      request(app).post('/api/follow-ups').send({}),
      request(app).get(`/api/follow-ups/${id}`),
      request(app).put(`/api/follow-ups/${id}`).send({}),
      request(app).post(`/api/follow-ups/${id}/reschedule`).send({}),
      request(app).post(`/api/follow-ups/${id}/complete`).send({}),
      request(app).post(`/api/follow-ups/${id}/cancel`).send({}),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401]);
  });

  it('validates follow-up data and Nairobi date boundaries', () => {
    const id = '507f1f77bcf86cd799439011';
    const valid = createFollowUpSchema.parse({
      targetType: 'Lead', targetId: id, subject: '  Proposal follow-up  ',
      dueAt: '2026-12-21T08:30:00.000Z', assignedPerson: id,
    });
    expect(valid.subject).toBe('Proposal follow-up');
    expect(() => createFollowUpSchema.parse({ targetType: 'Lead', targetId: 'bad', subject: '', dueAt: 'bad', assignedPerson: id })).toThrow();
    expect(() => rescheduleFollowUpSchema.parse({ dueAt: 'bad' })).toThrow();
    expect(() => followUpQuerySchema.parse({ effectiveStatus: 'Archived' })).toThrow();
    expect(followUpQuerySchema.parse({ search: '', status: '', effectiveStatus: '', targetType: '', targetId: '', assignedPerson: '', dateFrom: '', dateTo: '' }))
      .toMatchObject({ search: undefined, status: undefined, effectiveStatus: undefined, targetType: undefined, targetId: undefined, assignedPerson: undefined, dateFrom: undefined, dateTo: undefined });

    const now = new Date('2026-12-21T09:30:00.000Z');
    const bounds = nairobiTodayBounds(now);
    expect(bounds.start.toISOString()).toBe('2026-12-20T21:00:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-12-21T21:00:00.000Z');
  });

  it('derives overdue, today, upcoming and finalized follow-up statuses', () => {
    const id = '507f1f77bcf86cd799439011';
    const now = new Date('2026-12-21T09:30:00.000Z');
    const pending = new FollowUp({ targetType: 'Lead', target: id, subject: 'Test', dueAt: new Date('2026-12-20T20:59:59.999Z'), assignedPerson: id, status: 'Pending' });
    expect(effectiveStatus(pending, now)).toBe('Overdue');
    pending.dueAt = new Date('2026-12-21T08:30:00.000Z');
    expect(effectiveStatus(pending, now)).toBe('Today');
    pending.dueAt = new Date('2026-12-21T10:00:00.000Z');
    expect(effectiveStatus(pending, now)).toBe('Today');
    pending.dueAt = new Date('2026-12-22T10:00:00.000Z');
    expect(effectiveStatus(pending, now)).toBe('Upcoming');
    pending.status = 'Completed';
    expect(effectiveStatus(pending, now)).toBe('Completed');
  });

  it('rejects invalid customer input', () => {
    expect(() => customerSchema.parse({ fullName: '', country: 'Kenya' })).toThrow();
  });

  it('validates and normalizes customer input', () => {
    const customer = customerSchema.parse({
      fullName: '  Jane Doe  ',
      email: '  JANE@EXAMPLE.COM ',
      country: 'Kenya',
    });
    expect(customer.fullName).toBe('Jane Doe');
    expect(customer.email).toBe('jane@example.com');
  });

  it('defines one sparse index for each optional customer contact field', () => {
    const contactIndexes = Customer.schema.indexes().filter(([fields]) => fields.email === 1 || fields.phone === 1);
    expect(contactIndexes).toHaveLength(2);
    expect(contactIndexes.every(([, options]) => options?.sparse === true)).toBe(true);
  });

  it('validates and normalizes lead creation data', () => {
    const lead = createLeadSchema.parse({
      fullName: '  Jane Doe  ',
      email: '  JANE@EXAMPLE.COM ',
      phone: '',
      source: 'Referral',
      requestedService: '  Website design  ',
      estimatedBudgetKes: 250000,
    });

    expect(lead).toMatchObject({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      phone: undefined,
      country: 'Kenya',
      source: 'Referral',
      requestedService: 'Website design',
      estimatedBudgetKes: 250000,
      status: 'New',
      priority: 'Medium',
    });
  });

  it('rejects invalid lead contact details, required fields, enums, and budgets', () => {
    const validLead = {
      fullName: 'Jane Doe',
      source: 'Website',
      requestedService: 'Web development',
    };

    expect(() => createLeadSchema.parse({ ...validLead, email: 'invalid' })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, phone: 'letters only' })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, estimatedBudgetKes: -1 })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, estimatedBudgetKes: Number.NaN })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, source: 'Search engine' })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, fullName: ' ' })).toThrow();
    expect(() => createLeadSchema.parse({ ...validLead, requestedService: '' })).toThrow();
    expect(() => updateLeadSchema.parse(validLead)).toThrow();
  });

  it('validates lead filters, sorting, and pagination', () => {
    expect(leadQuerySchema.parse({ status: 'Qualified', source: 'Email', priority: 'High', page: '2', limit: '10' }))
      .toMatchObject({ status: 'Qualified', source: 'Email', priority: 'High', page: 2, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' });
    expect(leadQuerySchema.parse({ search: '', status: '', source: '  ', priority: '', requestedService: '' }))
      .toMatchObject({ search: undefined, status: undefined, source: undefined, priority: undefined, requestedService: undefined });
    expect(() => leadQuerySchema.parse({ page: '0' })).toThrow();
    expect(() => leadQuerySchema.parse({ limit: '101' })).toThrow();
    expect(() => leadQuerySchema.parse({ status: 'Pending' })).toThrow();
  });
});
