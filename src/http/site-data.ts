import { ApplicationCommandOptionType as Option } from 'discord.js';
import { ALL_COMMANDS } from '../discord/commands/index.js';

export interface SiteStats {
  guilds: number | null;
  latencyMs: number | null;
  ready: boolean | null;
  uptimeSec: number;
  commands: number;
}

export interface SiteCommand {
  name: string;
  category: string;
  description: string;
  example: string;
  permissions: string;
}

// Public guidance only. The ACL engine checks the specific action and target at execution.
function access(category: string, sub: string): string {
  switch (category) {
    case 'help': case 'about': case 'language': return 'No panel login needed';
    case 'account': return sub === 'login' ? 'Panel sign-in' : 'Your own account';
    case 'admin': return 'Panel administrator permissions for this action';
    case 'config': return 'Discord server administrator';
    case 'acl':
      if (sub === 'check') return 'In a Discord server';
      return sub.startsWith('mapping-') ? 'Panel OAuth administration' : 'Discord server administrator';
    case 'console': return sub === 'list' || sub === 'close' ? 'Your console sessions' : 'Server console access';
    case 'files': return ['upload', 'edit'].includes(sub) ? 'File write access' : 'File read access';
    case 'backups': return ['list', 'groups', 'download'].includes(sub) ? 'Backup read access' : 'Backup management';
    case 'database': return 'Database access for the selected action';
    case 'network': return 'Network access for the selected action';
    default: return 'Panel server access and permission for the selected action';
  }
}

const samples: Record<string, string> = {
  server: 'survival', command: 'list', path: '/server.properties', locale: 'en',
  url: 'https://panel.example.com', name: 'survival', query: 'properties',
  enabled: 'true', locked: 'true', action_pattern: 'server.view', role: '@Moderators',
  email: 'alex@example.com', username: 'alex', memory: '4096', disk: '10240', cpu: '100',
};

// Derive documentation from the same definitions used for Discord registration.
export const siteCommands: SiteCommand[] = ALL_COMMANDS.flatMap(({ data }) => {
  const command = data.toJSON();
  const subs = command.options?.filter(o => o.type === Option.Subcommand) ?? [];
  return (subs.length ? subs : [command]).map(entry => {
    const sub = entry === command ? '' : entry.name;
    const name = `/${command.name}${sub ? ` ${sub}` : ''}`;
    const example = [name];
    for (const option of entry.options ?? []) {
      if (!('required' in option && option.required)) continue;
      const choice = 'choices' in option ? option.choices?.[0]?.value : undefined;
      const value = choice ?? samples[option.name] ?? `<${option.name}>`;
      example.push(`${option.name}:${value}`);
    }
    return { name, category: command.name, description: entry.description,
      example: example.join(' '), permissions: access(command.name, sub) };
  });
});
