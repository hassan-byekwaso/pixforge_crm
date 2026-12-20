import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './app.js';
import { customerSchema } from './validators/customer.js';

describe('PixForge CRM API foundation', () => {
  it('reports service health without a database connection', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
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
});
