import { describe, expect, it } from 'vitest';
import { can, routeModule, visible } from './access';
import type { Me } from './api';

const base: Me = { id: 1, user: 'a', role: 'user', roleLabel: '', totp: false, recovery_left: 0, passkeys: 0, system: false, project: null, projects: [] };
const member = (perms: Record<string, string>): Me => ({
  ...base,
  project: {
    id: 1,
    name: 'P',
    owner: false,
    frozen: false,
    perms: { board: 'none', tasks: 'none', gdd: 'none', finance: 'none', reports: 'none', shares: 'none', ai: 'none', ...perms } as never,
  },
});

describe('access', () => {
  it('owner can do everything including owner-only', () => {
    const me: Me = { ...base, project: { ...member({}).project!, owner: true } };
    expect(can(me, 'finance', 'delete')).toBe(true);
    expect(can(me, 'finance', 'owner')).toBe(true);
  });
  it('member levels are ordered', () => {
    const me = member({ board: 'edit' });
    expect(can(me, 'board', 'view')).toBe(true);
    expect(can(me, 'board', 'edit')).toBe(true);
    expect(can(me, 'board', 'delete')).toBe(false);
    expect(can(me, 'board', 'owner')).toBe(false);
    expect(can(me, 'finance', 'view')).toBe(false);
  });
  it('no project means nothing', () => {
    expect(can(base, 'board', 'view')).toBe(false);
  });
  it('frozen project allows only viewing', () => {
    const me = member({ board: 'delete' });
    me.project!.frozen = true;
    expect(can(me, 'board', 'view')).toBe(true);
    expect(can(me, 'board', 'edit')).toBe(false);
  });
  it('routes map to modules and hide when none', () => {
    expect(routeModule.finans).toBe('finance');
    expect(routeModule.gorevler).toBe('tasks');
    expect(visible(member({ board: 'view' }), 'pano')).toBe(true);
    expect(visible(member({ board: 'view' }), 'finans')).toBe(false);
    expect(visible(member({}), 'hesap')).toBe(true);
    expect(visible(member({}), 'sistem')).toBe(false);
    expect(visible({ ...base, system: true }, 'sistem')).toBe(true);
    expect(visible({ ...base, system: true }, 'projeler')).toBe(true);
  });
});
