import { BadRequestException, Injectable } from '@nestjs/common';
import { InterestSignup, InterestTopic, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInterestSignupDto } from './dto/create-interest-signup.dto';

/** What the public endpoint answers: enough to say "you're on the list", nothing about anyone else. */
export interface InterestReceipt {
  id: string;
  topic: InterestTopic;
  createdAt: string;
}

/** Admin rows are capped: a waitlist read is a skim, and the export is the CSV of this. */
const ADMIN_LIST_LIMIT = 500;

@Injectable()
export class InterestService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records the ask, once. The same topic and the same email or phone
   * returns the first row rather than a second one — pressing "Notify me"
   * twice is the ordinary case, and a waitlist that counts it twice lies
   * about demand.
   */
  async create(dto: CreateInterestSignupDto): Promise<InterestReceipt> {
    const email = dto.email?.trim() || undefined;
    const phone = dto.phone?.replace(/[\s-]/g, '') || undefined;
    if (!email && !phone) {
      throw new BadRequestException('Leave an email address or a phone number so we can tell you');
    }

    const existing = await this.prisma.interestSignup.findFirst({
      where: { topic: dto.topic, OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] },
      orderBy: { createdAt: 'asc' },
    });
    const row =
      existing ??
      (await this.prisma.interestSignup.create({
        data: {
          topic: dto.topic,
          name: dto.name,
          email,
          phone,
          city: dto.city,
          message: dto.message,
        },
      }));
    return receipt(row);
  }

  /** Newest first, optionally one topic — the admin waitlist screen. */
  async list(topic?: InterestTopic, q?: string) {
    const term = q?.trim();
    const contains = { contains: term, mode: 'insensitive' as const };
    const where: Prisma.InterestSignupWhereInput = {
      ...(topic ? { topic } : {}),
      ...(term ? { OR: [{ name: contains }, { email: contains }, { phone: contains }, { city: contains }] } : {}),
    };
    const [rows, counts] = await Promise.all([
      this.prisma.interestSignup.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: ADMIN_LIST_LIMIT,
      }),
      this.prisma.interestSignup.groupBy({ by: ['topic'], _count: { _all: true } }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        topic: row.topic,
        name: row.name ?? undefined,
        email: row.email ?? undefined,
        phone: row.phone ?? undefined,
        city: row.city ?? undefined,
        message: row.message ?? undefined,
        createdAt: row.createdAt.toISOString(),
      })),
      counts: Object.fromEntries(counts.map((c) => [c.topic, c._count._all])) as Partial<Record<InterestTopic, number>>,
    };
  }
}

function receipt(row: InterestSignup): InterestReceipt {
  return { id: row.id, topic: row.topic, createdAt: row.createdAt.toISOString() };
}
