import {
  CheckboxBuilder,
  CheckboxGroupBuilder,
  CheckboxGroupOptionBuilder,
  FileUploadBuilder,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  RadioGroupBuilder,
  RadioGroupOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { describe, expect, it } from 'vitest';
import { BRANDING } from '../src/config/branding.js';
import { getTranslator } from '../src/i18n/index.js';
import { decodeCustomId, encodeCustomId } from '../src/discord/ui/custom-id.js';
import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  V2_EPHEMERAL_FLAGS,
  V2_FLAGS,
  buildAccessDeniedCard,
  buildErrorCard,
  buildNoticeCard,
  buildSuccessCard,
  buildV2Payload,
  inspectV2Metrics,
} from '../src/discord/ui/v2.js';
import {
  TokenStore,
  buildActivityCardPayload,
  buildActivityDetailCard,
} from '../src/discord/commands/_shared.js';
import { aboutCommand } from '../src/discord/commands/about.js';
import { accountCommand } from '../src/discord/commands/account.js';
import { helpCommand } from '../src/discord/commands/help.js';
import { languageCommand } from '../src/discord/commands/language.js';

describe('CustomId codec', () => {
  it('encodes, decodes, and sanitizes colons', () => {
    const id = encodeCustomId('srv', 'pwr', 'uuid:123', 'start');
    expect(id).toBe('cb:v1:srv:pwr:uuid_123:start');
    const decoded = decodeCustomId(id);
    expect(decoded).toEqual({
      namespace: 'srv',
      action: 'pwr',
      args: ['uuid_123', 'start'],
      raw: id,
    });
  });

  it('rejects custom IDs exceeding 100 chars', () => {
    expect(() => encodeCustomId('srv', 'pwr', 'x'.repeat(100))).toThrow(/100-character/);
    expect(decodeCustomId('legacy:id')).toBeNull();
  });
});

function collectTextDisplays(components: readonly unknown[]): string[] {
  const texts: string[] = [];
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const obj =
      'toJSON' in node && typeof (node as { toJSON?: unknown }).toJSON === 'function'
        ? (node as { toJSON(): Record<string, unknown> }).toJSON()
        : (node as Record<string, unknown>);
    if (obj.type === 10 && typeof obj.content === 'string') {
      texts.push(obj.content);
    }
    if (Array.isArray(obj.components)) {
      for (const child of obj.components) visit(child);
    }
    if (obj.accessory && typeof obj.accessory === 'object') {
      visit(obj.accessory);
    }
  };
  for (const top of components) visit(top);
  return texts;
}

describe('Discord Components V2 builders & limits', () => {
  const tr = getTranslator('en');

  it('sets IS_COMPONENTS_V2 without legacy content or embeds', () => {
    const refreshId = encodeCustomId('srv', 'ref', '1');
    const payload = buildNoticeCard({
      title: 'Server Status',
      body: 'All systems nominal.',
      tr,
      imageAttachmentName: 'card.png',
      clearAttachments: true,
      ephemeral: true,
      buttons: [
        new ButtonBuilder()
          .setCustomId(refreshId)
          .setLabel('Refresh')
          .setStyle(ButtonStyle.Secondary),
      ],
    });

    expect(payload.flags).toBe(V2_EPHEMERAL_FLAGS);
    expect(payload.flags & MessageFlags.IsComponentsV2).toBe(MessageFlags.IsComponentsV2);
    expect('content' in payload).toBe(false);
    expect('embeds' in payload).toBe(false);
    expect(payload.attachments).toEqual([]);

    const serialized = payload.components.map((c) => ('toJSON' in c ? c.toJSON() : c));
    const jsonText = JSON.stringify(serialized);
    const allMarkdown = collectTextDisplays(serialized).join('\n');
    const headings = allMarkdown.match(/^#{1,3} /gm) ?? [];
    expect(headings).toHaveLength(1);
    expect(allMarkdown).not.toContain(tr('brand.footer'));
    expect(jsonText).toContain(refreshId);

    const withMeta = buildNoticeCard({
      title: 'Server Status',
      body: 'All systems nominal.',
      tr,
      footerExtra: 'Panel 12345678',
    });
    const metaSerialized = withMeta.components.map((c) => ('toJSON' in c ? c.toJSON() : c));
    const metaMarkdown = collectTextDisplays(metaSerialized).join('\n');
    expect(withMeta.flags).toBe(V2_FLAGS);
    expect(metaMarkdown.match(/^#{1,3} /gm) ?? []).toHaveLength(1);
    expect(metaMarkdown).toContain('-# Panel 12345678');
    expect(metaMarkdown).not.toContain(tr('brand.footer'));

    const errPayload = buildErrorCard(
      tr,
      'Panel API error',
      'Panel API error (422): Allocation port 25565 is already assigned.',
    );
    const errSerialized = errPayload.components.map((c) => ('toJSON' in c ? c.toJSON() : c));
    const errMarkdown = collectTextDisplays(errSerialized).join('\n');
    expect(errPayload.flags).toBe(V2_EPHEMERAL_FLAGS);
    expect(errMarkdown.match(/^#{1,3} /gm) ?? []).toHaveLength(1);
    expect(errMarkdown).toContain('## Panel API error');
    expect(errMarkdown).toContain(
      'Panel API error (422): Allocation port 25565 is already assigned.',
    );
    expect(errMarkdown).not.toContain(tr('brand.footer'));

    expect(BRANDING.colors.primary).toBe(0x0f6b63);
    expect(BRANDING.colors.admin).toBe(0x4fb3a6);

    const activityStore = new TokenStore<{ title: string; events: never[] }>();
    const activityPayload = buildActivityCardPayload({
      title: 'Activity',
      subtitle: 'srv-1',
      accentColor: BRANDING.colors.primary,
      namespace: 'srv',
      pageAction: 'actpage',
      detailAction: 'actdetail',
      targetArg: 'uuid-1',
      page: { data: [], total: 0, page: 1, per_page: 12 },
      tr,
      emptyText: 'No activity recorded.',
      activityCache: activityStore,
    });
    const actMarkdown = collectTextDisplays(activityPayload.components).join('\n');
    expect(actMarkdown.match(/^#{1,3} /gm) ?? []).toHaveLength(1);
    expect(actMarkdown).not.toContain(tr('brand.footer'));

    const detailPayload = buildActivityDetailCard(
      {
        event: 'server:power.start',
        data: { signal: 'start' },
        is_api: true,
        created: '2026-12-12T00:00:00Z',
        user: { username: 'lumi' },
      },
      BRANDING.colors.primary,
      tr,
    );
    const detailMarkdown = collectTextDisplays(detailPayload.components).join('\n');
    expect(detailMarkdown.match(/^#{1,3} /gm) ?? []).toHaveLength(1);
    expect(detailMarkdown).not.toContain(tr('brand.footer'));

    const metrics = inspectV2Metrics(payload.components);
    expect(metrics.withinLimits).toBe(true);
    expect(metrics.topLevelCount).toBe(1);
    expect(metrics.totalComponentCount).toBeLessThanOrEqual(40);
    expect(metrics.totalTextChars).toBeLessThanOrEqual(4000);
  });

  it('builds all 10 ACL denial remediation cards within V2 budgets', () => {
    const reasons = [
      'panel_not_configured',
      'not_linked',
      'oauth_link_required',
      'oauth_user_not_found',
      'account_suspended_or_frozen',
      'missing_panel_scopes',
      'missing_server_permissions',
      'acl_denied',
      'discord_admin_required',
      'admin_key_not_configured',
    ] as const;

    for (const reason of reasons) {
      const card = buildAccessDeniedCard(
        {
          allowed: false,
          reason,
          panelUrl: 'https://panel.example.com',
          oauthProviderUuid: 'prov-1',
          keyStart: 'c7sp_abcdefghijk',
          missingPermissions: { user: ['account.infos'], server: ['control.start'], admin: [] },
        },
        tr,
        {
          action: 'server.view',
          loginUrl: 'https://panel.example.com/account/api-keys/create',
          upgradeUrl: 'https://panel.example.com/account/api-keys/update',
          oauthRedirectUrl: 'https://panel.example.com/api/auth/oauth/redirect/prov-1',
        },
      );
      expect(card.flags & MessageFlags.IsComponentsV2).toBe(MessageFlags.IsComponentsV2);
      if (reason === 'acl_denied') {
        expect(JSON.stringify(card.components)).toContain('server.view');
      }
      expect(inspectV2Metrics(card.components).withinLimits).toBe(true);
    }
  });

  it('flags synthetic payloads exceeding V2 limits', () => {
    const huge = new ContainerBuilder()
      .setAccentColor(BRANDING.colors.primary)
      .addTextDisplayComponents(
        (t) => t.setContent('a'.repeat(2500)),
        (t) => t.setContent('b'.repeat(2500)),
      );
    const metrics = inspectV2Metrics([huge]);
    expect(metrics.withinLimits).toBe(false);
    expect(metrics.totalTextChars).toBe(5000);

    const err = buildErrorCard(tr, 'Error', 'Failed');
    const ok = buildSuccessCard(tr, 'OK', 'Done');
    expect(err.flags).toBe(V2_EPHEMERAL_FLAGS);
    expect(ok.flags).toBe(V2_FLAGS);
  });

  it('serializes Modal V2 components (Label, RadioGroup, Checkbox, CheckboxGroup, FileUpload)', () => {
    const modal = new ModalBuilder()
      .setCustomId(encodeCustomId('acct', 'testmodal'))
      .setTitle('Modal V2')
      .addLabelComponents(
        new LabelBuilder()
          .setLabel('Input')
          .setTextInputComponent(
            new TextInputBuilder().setCustomId('txt').setStyle(TextInputStyle.Short),
          ),
        new LabelBuilder()
          .setLabel('Preset')
          .setRadioGroupComponent(
            new RadioGroupBuilder()
              .setCustomId('rg')
              .addOptions(
                new RadioGroupOptionBuilder().setLabel('A').setValue('a').setDefault(true),
                new RadioGroupOptionBuilder().setLabel('B').setValue('b'),
              ),
          ),
        new LabelBuilder()
          .setLabel('Flags')
          .setCheckboxGroupComponent(
            new CheckboxGroupBuilder()
              .setCustomId('cg')
              .addOptions(new CheckboxGroupOptionBuilder().setLabel('X').setValue('x')),
          ),
        new LabelBuilder()
          .setLabel('Confirm')
          .setCheckboxComponent(new CheckboxBuilder().setCustomId('cb').setDefault(false)),
        new LabelBuilder()
          .setLabel('File')
          .setFileUploadComponent(new FileUploadBuilder().setCustomId('fu').setMaxValues(1)),
      );

    const json = modal.toJSON();
    expect(json.components).toHaveLength(5);
    expect(json.components.map((c) => c.type)).toEqual([18, 18, 18, 18, 18]);
  });

  it('serializes command definitions cleanly', () => {
    for (const cmd of [accountCommand, languageCommand, helpCommand, aboutCommand]) {
      const json = cmd.data.toJSON();
      expect(json.name.length).toBeGreaterThan(0);
      expect(json.description.length).toBeGreaterThan(0);
    }
    const emptyV2 = buildV2Payload([new ContainerBuilder().addTextDisplayComponents((t) => t.setContent('hi'))]);
    expect(inspectV2Metrics(emptyV2.components).withinLimits).toBe(true);
  });
});
