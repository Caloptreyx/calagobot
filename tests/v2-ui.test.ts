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

describe('Discord Components V2 builders & limits', () => {
  const tr = getTranslator('en');

  it('sets IS_COMPONENTS_V2 without legacy content or embeds', () => {
    const payload = buildNoticeCard({
      title: 'Server Status',
      body: 'All systems nominal.',
      tr,
      imageAttachmentName: 'card.png',
      clearAttachments: true,
      ephemeral: true,
      buttons: [
        new ButtonBuilder()
          .setCustomId(encodeCustomId('srv', 'ref', '1'))
          .setLabel('Refresh')
          .setStyle(ButtonStyle.Secondary),
      ],
    });

    expect(payload.flags).toBe(V2_EPHEMERAL_FLAGS);
    expect(payload.flags & MessageFlags.IsComponentsV2).toBe(MessageFlags.IsComponentsV2);
    expect('content' in payload).toBe(false);
    expect('embeds' in payload).toBe(false);
    expect(payload.attachments).toEqual([]);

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
          loginUrl: 'https://panel.example.com/account/api-keys/create',
          upgradeUrl: 'https://panel.example.com/account/api-keys/update',
          oauthRedirectUrl: 'https://panel.example.com/api/auth/oauth/redirect/prov-1',
        },
      );
      expect(card.flags & MessageFlags.IsComponentsV2).toBe(MessageFlags.IsComponentsV2);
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
