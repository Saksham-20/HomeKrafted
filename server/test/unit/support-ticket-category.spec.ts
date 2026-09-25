import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UserRole } from '@prisma/client';
import { SupportService } from '../../src/support/support.service';
import { CreateSupportTicketDto, RIDER_SUPPORT_CATEGORIES } from '../../src/support/dto/create-support-ticket.dto';
import { mapTicket } from '../../src/support/support.mapper';

/**
 * R4 — a rider's support ticket carries a category from a closed list.
 * The list is the contract with the rider app's help menu.
 */
const valid = { subject: 'Where is my payout', channel: 'chat', message: 'It has been two weeks.' };

async function errorsFor(extra: Record<string, unknown>) {
  const dto = plainToInstance(CreateSupportTicketDto, { ...valid, ...extra });
  return validate(dto, { whitelist: true, forbidNonWhitelisted: true });
}

describe('RIDER_SUPPORT_CATEGORIES', () => {
  it('is exactly the seven categories the contract lists, in order', () => {
    expect([...RIDER_SUPPORT_CATEGORIES]).toEqual([
      'payout',
      'cash_deposit',
      'order_problem',
      'app_problem',
      'safety_accident',
      'account_documents',
      'other',
    ]);
  });
});

describe('CreateSupportTicketDto.category', () => {
  it('is optional — every pre-R4 client keeps working', async () => {
    expect(await errorsFor({})).toHaveLength(0);
  });

  it.each([...RIDER_SUPPORT_CATEGORIES])('accepts %s', async (category) => {
    expect(await errorsFor({ category })).toHaveLength(0);
  });

  it('refuses a category outside the list', async () => {
    const errors = await errorsFor({ category: 'refund_me_now' });
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('category');
  });

  it('refuses a differently-cased spelling — the list is the contract', async () => {
    expect(await errorsFor({ category: 'Payout' })).toHaveLength(1);
  });
});

function serviceCapturing() {
  const create = jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
    Promise.resolve({
      id: 't1',
      userId: data.userId,
      subject: data.subject,
      channel: data.channel,
      status: 'open',
      orderRef: null,
      category: data.category,
      createdAt: new Date('2026-09-25T00:00:00.000Z'),
      updatedAt: new Date('2026-09-25T00:00:00.000Z'),
      messages: [],
    }),
  );
  const service = new SupportService({ supportTicket: { create } } as never);
  return { service, create };
}

describe('SupportService.create — who may set a category', () => {
  const dto = { ...valid, category: 'payout' } as CreateSupportTicketDto;

  it('stores the category for a rider', async () => {
    const { service, create } = serviceCapturing();
    await service.create('u1', dto, UserRole.rider);
    expect(create.mock.calls[0][0].data.category).toBe('payout');
  });

  it('ignores a category from a shopper — a "payout" tag on a customer ticket would send the desk looking for a rider payout that does not exist', async () => {
    const { service, create } = serviceCapturing();
    await service.create('u1', dto, UserRole.consumer);
    expect(create.mock.calls[0][0].data.category).toBeNull();
  });

  it('ignores a category from a HomeKrafter too', async () => {
    const { service, create } = serviceCapturing();
    await service.create('u1', dto, UserRole.seller);
    expect(create.mock.calls[0][0].data.category).toBeNull();
  });

  it('stores null when a rider sends none', async () => {
    const { service, create } = serviceCapturing();
    await service.create('u1', { ...valid } as CreateSupportTicketDto, UserRole.rider);
    expect(create.mock.calls[0][0].data.category).toBeNull();
  });

  it('stores null when the caller’s role is unknown — the old two-argument call shape still works', async () => {
    const { service, create } = serviceCapturing();
    await service.create('u1', dto);
    expect(create.mock.calls[0][0].data.category).toBeNull();
  });
});

describe('mapTicket', () => {
  const base = {
    id: 't1',
    userId: 'u1',
    subject: 's',
    channel: 'chat',
    status: 'open',
    orderRef: null,
    createdAt: new Date('2026-09-25T00:00:00.000Z'),
    updatedAt: new Date('2026-09-25T00:00:00.000Z'),
    messages: [],
  };

  it('carries the category, and null — never undefined — when there is none', () => {
    expect(mapTicket({ ...base, category: 'payout' } as never).category).toBe('payout');
    expect(mapTicket({ ...base, category: null } as never).category).toBeNull();
  });
});
