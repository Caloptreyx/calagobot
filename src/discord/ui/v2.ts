import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type APIMessageTopLevelComponent,
  type JSONEncodable,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import type { AccessResult } from '../../acl/engine.js';
import { BRANDING } from '../../config/branding.js';
import type { Translator } from '../../i18n/index.js';
import { UI_ICONS } from './icons.js';

export { UI_ICONS };

export const V2_MAX_TOP_LEVEL = 10;
export const V2_MAX_TOTAL_COMPONENTS = 40;
export const V2_MAX_TEXT_CHARS = 4000;

export const V2_FLAGS = MessageFlags.IsComponentsV2;
export const V2_EPHEMERAL_FLAGS = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

export type V2TopLevelComponent = JSONEncodable<APIMessageTopLevelComponent> | APIMessageTopLevelComponent;

export interface V2MessagePayload {
  flags: number;
  components: V2TopLevelComponent[];
  files?: AttachmentBuilder[];
  attachments?: [];
}

/**
 * Builds a strict Discord Components V2 message payload (no content, no embeds).
 */
export function buildV2Payload(
  components: V2TopLevelComponent[],
  options: {
    ephemeral?: boolean;
    files?: AttachmentBuilder[];
    /** Set true when editing an existing message to replace attachment:// images cleanly. */
    clearAttachments?: boolean;
  } = {},
): V2MessagePayload {
  const payload: V2MessagePayload = {
    flags: options.ephemeral ? V2_EPHEMERAL_FLAGS : V2_FLAGS,
    components,
  };
  if (options.files && options.files.length > 0) {
    payload.files = options.files;
  }
  if (options.clearAttachments) {
    payload.attachments = [];
  }
  return payload;
}

/**
 * Truncates text safely within Discord's TextDisplay constraints.
 */
export function truncateTextDisplay(text: string, maxChars = 3500): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  const sliced = text.slice(0, maxChars - 1);
  // If we cut inside an open code fence, close it cleanly.
  const fenceCount = (sliced.match(/```/g) ?? []).length;
  if (fenceCount % 2 === 1 && maxChars > 10) {
    return `${text.slice(0, maxChars - 5)}\n\`\`\``;
  }
  return `${sliced}…`;
}

export function createCardContainer(accentColor: number = BRANDING.colors.primary): ContainerBuilder {
  return new ContainerBuilder().setAccentColor(accentColor);
}

export function addCardFooter(
  container: ContainerBuilder,
  tr: Translator,
  extra?: string,
): ContainerBuilder {
  const footerText = extra ? `${tr('brand.footer')} • ${extra}` : tr('brand.footer');
  return container
    .addSeparatorComponents((sep) =>
      sep.setDivider(true).setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents((t) => t.setContent(`-# ${footerText}`));
}

export interface NoticeCardOptions {
  title: string;
  body: string;
  accentColor?: number;
  tr: Translator;
  buttons?: ButtonBuilder[];
  imageAttachmentName?: string;
  imageDescription?: string;
  thumbnailAttachmentName?: string;
  fileAttachmentName?: string;
  files?: AttachmentBuilder[];
  footerExtra?: string;
  ephemeral?: boolean;
  clearAttachments?: boolean;
}

export function buildNoticeCard(options: NoticeCardOptions): V2MessagePayload {
  const container = createCardContainer(options.accentColor ?? BRANDING.colors.primary);

  const headerMarkdown = `## ${options.title}\n${truncateTextDisplay(options.body, 3200)}`;
  if (options.thumbnailAttachmentName) {
    container.addSectionComponents((section) =>
      section
        .addTextDisplayComponents((t) => t.setContent(headerMarkdown))
        .setThumbnailAccessory((thumb) =>
          thumb.setURL(`attachment://${options.thumbnailAttachmentName}`),
        ),
    );
  } else {
    container.addTextDisplayComponents((t) => t.setContent(headerMarkdown));
  }

  if (options.imageAttachmentName) {
    container.addMediaGalleryComponents((gallery) =>
      gallery.addItems((item) => {
        item.setURL(`attachment://${options.imageAttachmentName}`);
        if (options.imageDescription) {
          item.setDescription(options.imageDescription.slice(0, 1024));
        }
        return item;
      }),
    );
  }

  if (options.fileAttachmentName) {
    container.addFileComponents((file) =>
      file.setURL(`attachment://${options.fileAttachmentName}`),
    );
  }

  if (options.buttons && options.buttons.length > 0) {
    for (let i = 0; i < options.buttons.length; i += 5) {
      const slice = options.buttons.slice(i, i + 5);
      container.addActionRowComponents(
        new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...slice),
      );
    }
  }

  addCardFooter(container, options.tr, options.footerExtra);

  return buildV2Payload([container], {
    ephemeral: options.ephemeral,
    files: options.files,
    clearAttachments: options.clearAttachments,
  });
}

export function buildErrorCard(
  tr: Translator,
  title: string,
  message: string,
  ephemeral = true,
): V2MessagePayload {
  return buildNoticeCard({
    title: title.startsWith(UI_ICONS.error) ? title : `${UI_ICONS.error} ${title}`,
    body: message,
    accentColor: BRANDING.colors.danger,
    tr,
    ephemeral,
  });
}

export function buildSuccessCard(
  tr: Translator,
  title: string,
  message: string,
  options: { ephemeral?: boolean; buttons?: ButtonBuilder[]; footerExtra?: string } = {},
): V2MessagePayload {
  return buildNoticeCard({
    title: title.startsWith(UI_ICONS.success) ? title : `${UI_ICONS.success} ${title}`,
    body: message,
    accentColor: BRANDING.colors.success,
    tr,
    buttons: options.buttons,
    footerExtra: options.footerExtra,
    ephemeral: options.ephemeral ?? false,
  });
}

export function buildAccessDeniedCard(
  denial: Extract<AccessResult<unknown>, { allowed: false }>,
  tr: Translator,
  links: {
    loginUrl?: string;
    upgradeUrl?: string;
    oauthRedirectUrl?: string;
  } = {},
): V2MessagePayload {
  const buttons: ButtonBuilder[] = [];
  let title = tr('auth.aclDeniedTitle');
  let body = tr('auth.aclDeniedDesc');
  let accentColor: number = BRANDING.colors.danger;

  switch (denial.reason) {
    case 'panel_not_configured':
      title = tr('common.errorTitle');
      body = tr('auth.panelNotConfigured');
      accentColor = BRANDING.colors.warning;
      break;
    case 'not_linked':
      title = tr('auth.notLinkedTitle');
      body = tr('auth.notLinkedDesc');
      accentColor = BRANDING.colors.primary;
      if (links.loginUrl) {
        buttons.push(
          new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(tr('auth.loginButton'))
            .setEmoji(UI_ICONS.login)
            .setURL(links.loginUrl),
        );
      }
      break;
    case 'oauth_link_required':
      title = tr('auth.oauthRequiredTitle');
      body = tr('auth.oauthRequiredDesc');
      accentColor = BRANDING.colors.warning;
      if (links.oauthRedirectUrl) {
        buttons.push(
          new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(tr('auth.oauthLinkButton'))
            .setEmoji(UI_ICONS.oauth)
            .setURL(links.oauthRedirectUrl),
        );
      }
      break;
    case 'oauth_user_not_found':
      title = tr('auth.oauthRequiredTitle');
      body = tr('auth.oauthUserNotFound');
      accentColor = BRANDING.colors.warning;
      if (links.oauthRedirectUrl) {
        buttons.push(
          new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(tr('auth.oauthLinkButton'))
            .setEmoji(UI_ICONS.oauth)
            .setURL(links.oauthRedirectUrl),
        );
      }
      break;
    case 'account_suspended_or_frozen':
      title = tr('auth.aclDeniedTitle');
      body = tr('auth.accountSuspended');
      break;
    case 'missing_panel_scopes': {
      title = tr('auth.upgradeScopesTitle');
      const missingList = [
        ...(denial.missingPermissions?.user ?? []),
        ...(denial.missingPermissions?.server ?? []),
        ...(denial.missingPermissions?.admin ?? []),
      ];
      body = `${tr('auth.upgradeScopesDesc', { scope: missingList[0] ?? 'required permissions' })}\n\n${missingList.map((p) => `\`${p}\``).join(', ')}`;
      accentColor = BRANDING.colors.warning;
      if (links.upgradeUrl) {
        buttons.push(
          new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(tr('auth.upgradeScopesButton'))
            .setEmoji(UI_ICONS.upgrade)
            .setURL(links.upgradeUrl),
        );
      }
      break;
    }
    case 'missing_server_permissions': {
      title = tr('auth.aclDeniedTitle');
      const missingList = denial.missingPermissions?.server ?? [];
      body = `${tr('auth.aclDeniedDesc', { action: missingList[0] ?? 'this action' })}\n${missingList.map((p) => `\`${p}\``).join(', ')}`;
      break;
    }
    case 'discord_admin_required':
      title = tr('auth.aclDeniedTitle');
      body = tr('auth.discordAdminRequired');
      break;
    case 'admin_key_not_configured':
      title = tr('common.errorTitle');
      body = tr('auth.adminKeyMissing');
      accentColor = BRANDING.colors.warning;
      break;
    case 'acl_denied':
    default:
      title = tr('auth.aclDeniedTitle');
      body = tr('auth.aclDeniedDesc');
      break;
  }

  return buildNoticeCard({
    title,
    body,
    accentColor,
    tr,
    buttons,
    ephemeral: true,
  });
}

export interface V2Metrics {
  topLevelCount: number;
  totalComponentCount: number;
  totalTextChars: number;
  withinLimits: boolean;
}

/**
 * Recursively computes Discord Components V2 budget metrics for validation and unit testing.
 */
export function inspectV2Metrics(components: readonly V2TopLevelComponent[]): V2Metrics {
  let totalComponentCount = 0;
  let totalTextChars = 0;

  const visit = (raw: unknown): void => {
    if (!raw || typeof raw !== 'object') return;
    const obj =
      'toJSON' in raw && typeof (raw as { toJSON?: unknown }).toJSON === 'function'
        ? (raw as { toJSON(): Record<string, unknown> }).toJSON()
        : (raw as Record<string, unknown>);

    totalComponentCount += 1;

    if (obj.type === ComponentType.TextDisplay && typeof obj.content === 'string') {
      totalTextChars += obj.content.length;
    }

    if (Array.isArray(obj.components)) {
      for (const child of obj.components) {
        visit(child);
      }
    }

    if (obj.accessory && typeof obj.accessory === 'object') {
      visit(obj.accessory);
    }

    if (obj.type === ComponentType.MediaGallery && Array.isArray(obj.items)) {
      // Each MediaGalleryItem counts toward Discord's 40-component budget.
      totalComponentCount += obj.items.length;
    }
  };

  for (const top of components) {
    visit(top);
  }

  const topLevelCount = components.length;
  return {
    topLevelCount,
    totalComponentCount,
    totalTextChars,
    withinLimits:
      topLevelCount <= V2_MAX_TOP_LEVEL &&
      totalComponentCount <= V2_MAX_TOTAL_COMPONENTS &&
      totalTextChars <= V2_MAX_TEXT_CHARS,
  };
}

export {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
};
