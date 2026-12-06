import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AgentsService } from './agents.service';

describe('AgentsService', () => {
  let prisma: { agent: Record<string, jest.Mock> };
  let service: AgentsService;
  const demo = { id: 'd1', name: 'Demo', demo: true };
  const user = { id: 'u1', name: 'Mine', demo: false };

  beforeEach(() => {
    prisma = {
      agent: {
        findUnique: jest.fn(({ where }) => Promise.resolve([demo, user].find((a) => a.id === where.id) ?? null)),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(({ data }) => Promise.resolve({ id: 'new', ...data })),
        update: jest.fn(({ data }) => Promise.resolve(data)),
        delete: jest.fn().mockResolvedValue(user),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    service = new AgentsService(prisma as never);
  });

  it('protects demo agents from deletion and pausing', async () => {
    await expect(service.remove('d1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update('d1', { status: 'PAUSED' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update('d1', { tools: ['calculator'] })).resolves.toEqual({ tools: ['calculator'] });
  });

  it('lets user agents be deleted', async () => {
    await service.remove('u1');
    expect(prisma.agent.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('caps user-created agents at 50', async () => {
    prisma.agent.count.mockResolvedValueOnce(50);
    await expect(service.create({ name: 'x1', type: 'y1', model: 'gpt-4.1-mini' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns 404 for an unknown agent', async () => {
    await expect(service.get('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists agents with their real execution count', async () => {
    await service.list();
    expect(prisma.agent.findMany.mock.calls[0][0].include._count).toEqual({ select: { executions: true } });
  });
});
