import { BadRequestException } from '@nestjs/common';
import { InterestService } from '../../src/interest/interest.service';

/** The waitlist / franchise intake (2026-11-29): one row per person per topic. */
function serviceWith(existing: object | null) {
  const created = { id: 'new', topic: 'app', createdAt: new Date('2026-11-29T10:00:00Z') };
  const prisma = {
    interestSignup: {
      findFirst: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockResolvedValue(created),
    },
  };
  return { service: new InterestService(prisma as never), prisma };
}

describe('InterestService.create', () => {
  it('needs an email or a phone', async () => {
    const { service } = serviceWith(null);
    await expect(service.create({ topic: 'app' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores a new ask with the phone stripped of spaces and dashes', async () => {
    const { service, prisma } = serviceWith(null);
    await service.create({ topic: 'franchise', phone: '+91 98765-43210', city: 'Mohali' });
    expect(prisma.interestSignup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ topic: 'franchise', phone: '+919876543210', city: 'Mohali' }),
    });
  });

  it('returns the first row when the same person asks twice', async () => {
    const first = { id: 'first', topic: 'app', createdAt: new Date('2026-11-01T10:00:00Z') };
    const { service, prisma } = serviceWith(first);
    const receipt = await service.create({ topic: 'app', email: 'a@b.co' });
    expect(receipt.id).toBe('first');
    expect(prisma.interestSignup.create).not.toHaveBeenCalled();
    expect(prisma.interestSignup.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { topic: 'app', OR: [{ email: 'a@b.co' }] } }),
    );
  });
});
