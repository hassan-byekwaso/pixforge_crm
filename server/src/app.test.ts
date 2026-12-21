import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './app.js';
import { customerSchema } from './validators/customer.js';
import { createLeadSchema, leadQuerySchema, updateLeadSchema } from './validators/lead.js';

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
    expect(() => leadQuerySchema.parse({ page: '0' })).toThrow();
    expect(() => leadQuerySchema.parse({ limit: '101' })).toThrow();
    expect(() => leadQuerySchema.parse({ status: 'Pending' })).toThrow();
  });
});
