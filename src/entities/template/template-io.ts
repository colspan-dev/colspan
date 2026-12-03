import type { IOptions } from 'sanitize-html'
import type {
  CanvasBlockInstance,
  GeneralTool,
  TemplateExportMeta,
  TemplateExportV1,
  TemplateValidationIssue,
  Tool,
  ToolCollectionItem,
} from './types'
import type { Atom, BlockNode, CellNode, RowNode } from '@/entities/block'
import type { BorderStyle } from '@/entities/style'
import { nanoid } from 'nanoid'
import sanitizeHtmlLib from 'sanitize-html'
import {
  BORDER_SIDES,
  BORDER_STYLES,
  normalizeBorderRadiusValue,
  normalizeBorderValue,
  normalizeEmailColor,
  normalizeOpacity,
} from '@/entities/style'
import { clone } from '@/shared/lib/clone'
import { splitCssDeclarations, splitCssProperty } from '@/shared/lib/css-style'
import { TEMPLATE_EXPORT_VERSION, TEMPLATE_MAX_COMPONENTS, TEMPLATE_MAX_JSON_BYTES } from './types'

interface CreateTemplateExportPayloadOptions {
  installed: CanvasBlockInstance[]
  general: GeneralTool
  title?: string
}

interface ParseTemplateExportPayloadOptions {
  maxComponents?: number
  maxJsonBytes?: number
  raw?: string
}

interface ParseTemplateExportPayloadResult {
  payload?: TemplateExportV1
  issues: TemplateValidationIssue[]
}

interface UnknownRecord {
  [key: string]: unknown
}

const TOOL_TYPES = new Set([
  'align',
  'bgImage',
  'columns',
  'colorPicker',
  'image',
  'input',
  'inputNumber',
  'multi',
  'padding',
  'select',
  'spacing',
  'textEditor',
  'toggle',
])

const BACKGROUND_REPEAT_VALUES = new Set(['repeat', 'no-repeat'])
const BACKGROUND_SIZE_VALUES = new Set(['unset', 'cover', 'contain'])
const BACKGROUND_POSITION_VALUES = new Set(['top', 'center', 'bottom', 'left', 'right'])
const EMAIL_TEXT_ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'li',
  'ol',
  'p',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
  'ul',
]

const EMAIL_TEXT_ALLOWED_ATTRIBUTES: IOptions['allowedAttributes'] = {
  '*': ['style'],
  'a': ['href', 'name', 'target', 'rel'],
}

const EMAIL_TEXT_ALLOWED_STYLES: NonNullable<IOptions['allowedStyles']> = {
  '*': {
    'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgb(a?)\([^)]*\)$/i],
    'border': [/^[\d\s.a-z#%,()-]+$/i],
    'border-radius': [/^[\d\s.%]+$/],
    'color': [/^#[0-9a-f]{3,8}$/i, /^rgb(a?)\([^)]*\)$/i],
    'display': [/^[a-z-]+$/i],
    'font-family': [/^[\w\s"',-]{1,200}$/],
    'font-size': [
      /^(?:(?:[1-9]\d?|1\d\d|2[0-4]\d|250)px|(?:0|[1-9]\d?)(?:\.\d+)?(?:em|rem)|[1-9]\d{0,2}(?:\.\d+)?%)$/,
    ],
    'font-style': [/^(normal|italic|oblique)$/],
    'font-weight': [/^(normal|bold|[1-9]00)$/],
    'height': [/^\d+(px|%)$/],
    'letter-spacing': [/^-?(?:0|[1-9]\d?)(?:\.\d+)?(?:px|em|rem)?$/],
    'line-height': [
      /^(?:(?:0|[1-9]\d?|1\d\d|2[0-4]\d|250)px|\d(?:\.\d+)?(?:em|rem)?|[1-9]\d{0,2}(?:\.\d+)?%)$/,
    ],
    'margin': [/^[\d\s.%-]+$/],
    'margin-bottom': [/^-?\d+(px|em|rem|%)$/],
    'margin-left': [/^-?\d+(px|em|rem|%)$/],
    'margin-right': [/^-?\d+(px|em|rem|%)$/],
    'margin-top': [/^-?\d+(px|em|rem|%)$/],
    'padding': [/^[\d\s.%]+$/],
    'padding-bottom': [/^\d+(px|em|rem|%)$/],
    'padding-left': [/^\d+(px|em|rem|%)$/],
    'padding-right': [/^\d+(px|em|rem|%)$/],
    'padding-top': [/^\d+(px|em|rem|%)$/],
    'text-align': [/^(left|right|center|justify)$/],
    'text-decoration': [/^[a-z\s-]+$/i],
    'width': [/^\d+(px|%)$/],
  },
}

const EMAIL_TEXT_SANITIZE_OPTIONS: IOptions = {
  allowedAttributes: EMAIL_TEXT_ALLOWED_ATTRIBUTES,
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedStyles: EMAIL_TEXT_ALLOWED_STYLES,
  allowedTags: EMAIL_TEXT_ALLOWED_TAGS,
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  parseStyleAttributes: true,
}

const EMAIL_BUTTON_ALLOWED_TAGS = ['b', 'code', 'em', 'i', 'span', 'strong', 'sub', 'sup', 'u']

const EMAIL_BUTTON_ALLOWED_STYLES: NonNullable<IOptions['allowedStyles']> = {
  '*': {
    'color': EMAIL_TEXT_ALLOWED_STYLES['*']!.color!,
    'font-family': EMAIL_TEXT_ALLOWED_STYLES['*']!['font-family']!,
    'font-size': EMAIL_TEXT_ALLOWED_STYLES['*']!['font-size']!,
    'font-style': EMAIL_TEXT_ALLOWED_STYLES['*']!['font-style']!,
    'font-weight': EMAIL_TEXT_ALLOWED_STYLES['*']!['font-weight']!,
    'letter-spacing': EMAIL_TEXT_ALLOWED_STYLES['*']!['letter-spacing']!,
    'line-height': EMAIL_TEXT_ALLOWED_STYLES['*']!['line-height']!,
    'text-decoration': EMAIL_TEXT_ALLOWED_STYLES['*']!['text-decoration']!,
  },
}

const EMAIL_BUTTON_SANITIZE_OPTIONS: IOptions = {
  allowedAttributes: { '*': ['style'] },
  allowedStyles: EMAIL_BUTTON_ALLOWED_STYLES,
  allowedTags: EMAIL_BUTTON_ALLOWED_TAGS,
  disallowedTagsMode: 'discard',
  parseStyleAttributes: true,
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validateBorderRadiusValue(
  value: unknown,
  path: string,
  issues: TemplateValidationIssue[],
) {
  if (normalizeBorderRadiusValue(value) === undefined) {
    pushIssue(
      issues,
      path,
      'borderRadius must be a strict four-corner object with non-negative finite values',
    )
  }
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function toOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function pushIssue(issues: TemplateValidationIssue[], path: string, message: string) {
  issues.push({ path, message })
}

function validateAllowedProperties(
  value: UnknownRecord,
  path: string,
  allowedProperties: readonly string[],
  issues: TemplateValidationIssue[],
) {
  const allowed = new Set(allowedProperties)

  Object.keys(value).forEach((property) => {
    if (!allowed.has(property))
      pushIssue(issues, `${path}.${property}`, `Unknown property "${property}"`)
  })
}

function createTemplateMeta(title?: string): TemplateExportMeta {
  const now = new Date().toISOString()

  return {
    id: `tpl_${nanoid(8)}`,
    title: title?.trim() || 'Untitled template',
    createdAt: now,
    updatedAt: now,
  }
}

function validateSchemaPath(
  value: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
) {
  if (value === undefined)
    return

  if (!isString(value)) {
    pushIssue(issues, path, 'Schema path must be a string')
    return
  }

  const parts = value.split('.')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    pushIssue(issues, path, 'Schema path must match "groupId.field"')
    return
  }

  if (!groupIds.has(parts[0]))
    pushIssue(issues, path, `Unknown group "${parts[0]}" in schema path`)
}

function validateGroupRef(
  value: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
  required = false,
) {
  if (value === undefined) {
    if (required)
      pushIssue(issues, path, 'Group reference is required')
    return
  }

  if (!isString(value)) {
    pushIssue(issues, path, 'Group reference must be a string')
    return
  }

  if (!groupIds.has(value))
    pushIssue(issues, path, `Unknown group "${value}"`)
}

function validateStyleBindings(
  value: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
) {
  if (value === undefined)
    return

  if (!isRecord(value)) {
    pushIssue(issues, path, 'styleBindings must be an object')
    return
  }

  Object.entries(value).forEach(([key, entry]) => {
    validateSchemaPath(entry, `${path}.${key}`, groupIds, issues)
  })
}

function validateTextChildren(
  value: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
) {
  if (value === undefined)
    return

  if (!Array.isArray(value)) {
    pushIssue(issues, path, 'text.children must be an array')
    return
  }

  value.forEach((child, index) => {
    const currentPath = `${path}[${index}]`

    if (!isRecord(child)) {
      pushIssue(issues, currentPath, 'Child node must be an object')
      return
    }

    if (child.type !== 'button') {
      pushIssue(issues, currentPath, 'Only button is allowed inside text.children')
      return
    }

    validateGroupRef(child.group, `${currentPath}.group`, groupIds, issues, true)
    validateSchemaPath(child.if, `${currentPath}.if`, groupIds, issues)
    validateSchemaPath(child.align, `${currentPath}.align`, groupIds, issues)
    validateSchemaPath(child.width, `${currentPath}.width`, groupIds, issues)
    validateSchemaPath(child.attrs, `${currentPath}.attrs`, groupIds, issues)
    validateSchemaPath(child.text, `${currentPath}.text`, groupIds, issues)
  })
}

function validateRowChild(
  child: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
) {
  if (!isRecord(child)) {
    pushIssue(issues, path, 'Row child must be an object')
    return
  }

  if (!isString(child.type)) {
    pushIssue(issues, `${path}.type`, 'Row child type must be a string')
    return
  }

  validateGroupRef(child.group, `${path}.group`, groupIds, issues, true)
  validateSchemaPath(child.if, `${path}.if`, groupIds, issues)
  validateSchemaPath(child.align, `${path}.align`, groupIds, issues)
  validateSchemaPath(child.width, `${path}.width`, groupIds, issues)

  switch (child.type) {
    case 'image':
      validateSchemaPath(child.attrs, `${path}.attrs`, groupIds, issues)
      validateSchemaPath(child.link, `${path}.link`, groupIds, issues)
      return
    case 'menu':
    case 'social':
      validateSchemaPath(child.items, `${path}.items`, groupIds, issues)
      return
    case 'text':
      validateSchemaPath(child.attrs, `${path}.attrs`, groupIds, issues)
      validateSchemaPath(child.link, `${path}.link`, groupIds, issues)
      validateSchemaPath(child.value, `${path}.value`, groupIds, issues)
      validateTextChildren(child.children, `${path}.children`, groupIds, issues)
      return
    case 'grid':
      validateSchemaPath(child.items, `${path}.items`, groupIds, issues)
      validateSchemaPath(child.gap, `${path}.gap`, groupIds, issues)
      return
    case 'button':
      validateSchemaPath(child.attrs, `${path}.attrs`, groupIds, issues)
      validateSchemaPath(child.text, `${path}.text`, groupIds, issues)
      return
    default:
      pushIssue(issues, `${path}.type`, `Unsupported row child type "${child.type}"`)
  }
}

function _validateSchema(
  value: unknown,
  path: string,
  groupIds: Set<string>,
  issues: TemplateValidationIssue[],
) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'schema must be an object')
    return
  }

  const root = value.root
  if (root !== undefined) {
    if (!isRecord(root)) {
      pushIssue(issues, `${path}.root`, 'schema.root must be an object')
    }
    else {
      validateSchemaPath(root.attrs, `${path}.root.attrs`, groupIds, issues)
      validateGroupRef(root.clickGroup, `${path}.root.clickGroup`, groupIds, issues)
    }
  }

  if (!Array.isArray(value.nodes)) {
    pushIssue(issues, `${path}.nodes`, 'schema.nodes must be an array')
    return
  }

  value.nodes.forEach((node, index) => {
    const currentPath = `${path}.nodes[${index}]`

    if (!isRecord(node)) {
      pushIssue(issues, currentPath, 'Schema node must be an object')
      return
    }

    if (!isString(node.type)) {
      pushIssue(issues, `${currentPath}.type`, 'Schema node type must be a string')
      return
    }

    validateSchemaPath(node.if, `${currentPath}.if`, groupIds, issues)

    if (node.type === 'row') {
      validateGroupRef(node.clickGroup, `${currentPath}.clickGroup`, groupIds, issues)
      validateStyleBindings(node.styleBindings, `${currentPath}.styleBindings`, groupIds, issues)

      if (!Array.isArray(node.children)) {
        pushIssue(issues, `${currentPath}.children`, 'row.children must be an array')
        return
      }

      node.children.forEach((child, childIndex) => {
        validateRowChild(child, `${currentPath}.children[${childIndex}]`, groupIds, issues)
      })

      return
    }

    if (node.type === 'divider') {
      validateGroupRef(node.group, `${currentPath}.group`, groupIds, issues, true)
      validateSchemaPath(node.color, `${currentPath}.color`, groupIds, issues)
      validateStyleBindings(node.styleBindings, `${currentPath}.styleBindings`, groupIds, issues)
      return
    }

    pushIssue(issues, `${currentPath}.type`, `Unsupported schema node type "${node.type}"`)
  })
}

function validateGeneral(general: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (!isRecord(general)) {
    pushIssue(issues, path, 'editor.general must be an object')
    return
  }

  validateAllowedProperties(general, path, ['padding', 'background', 'font', 'previewText'], issues)

  if (
    !Array.isArray(general.padding)
    || general.padding.length !== 4
    || general.padding.some(value => !isFiniteNumber(value))
  ) {
    pushIssue(issues, `${path}.padding`, 'general.padding must be a tuple of 4 finite numbers')
  }

  if (!isRecord(general.background)) {
    pushIssue(issues, `${path}.background`, 'general.background must be an object')
  }
  else {
    const background = general.background

    validateAllowedProperties(
      background,
      `${path}.background`,
      ['color', 'image', 'repeat', 'size', 'position'],
      issues,
    )

    if (!normalizeEmailColor(background.color))
      pushIssue(issues, `${path}.background.color`, 'background.color must be an email color')

    if (background.image !== undefined && !isString(background.image)) {
      pushIssue(issues, `${path}.background.image`, 'background.image must be a string')
    }

    if (!isString(background.repeat) || !BACKGROUND_REPEAT_VALUES.has(background.repeat)) {
      pushIssue(
        issues,
        `${path}.background.repeat`,
        'background.repeat must be "repeat" or "no-repeat"',
      )
    }

    if (!isString(background.size) || !BACKGROUND_SIZE_VALUES.has(background.size)) {
      pushIssue(
        issues,
        `${path}.background.size`,
        'background.size must be "unset", "cover" or "contain"',
      )
    }

    if (!isString(background.position) || !BACKGROUND_POSITION_VALUES.has(background.position)) {
      pushIssue(
        issues,
        `${path}.background.position`,
        'background.position must be "top", "center", "bottom", "left" or "right"',
      )
    }
  }

  if (!isString(general.font))
    pushIssue(issues, `${path}.font`, 'general.font must be a string')

  if (!isString(general.previewText))
    pushIssue(issues, `${path}.previewText`, 'general.previewText must be a string')
}

function validateSpacingTuple(
  value: unknown,
  path: string,
  issues: TemplateValidationIssue[],
  label: 'padding' | 'margin',
) {
  if (value === undefined)
    return

  if (
    !Array.isArray(value)
    || value.length !== 4
    || value.some(entry => !isFiniteNumber(entry))
  ) {
    pushIssue(issues, `${path}.${label}`, `${label} must be a tuple of 4 finite numbers`)
  }
}

function validateSpacingValue(value: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'spacing must be an object')
    return
  }

  validateAllowedProperties(value, path, ['padding', 'margin'], issues)

  validateSpacingTuple(value.padding, path, issues, 'padding')
  validateSpacingTuple(value.margin, path, issues, 'margin')
}

function validateBackgroundImageValue(
  value: unknown,
  path: string,
  issues: TemplateValidationIssue[],
) {
  if (value === undefined)
    return

  if (!isRecord(value)) {
    pushIssue(issues, path, 'backgroundImage must be an object')
    return
  }

  validateAllowedProperties(value, path, ['url', 'repeat', 'size', 'position'], issues)

  if (!isString(value.url))
    pushIssue(issues, `${path}.url`, 'backgroundImage.url must be a string')

  if (!isString(value.repeat) || !BACKGROUND_REPEAT_VALUES.has(value.repeat)) {
    pushIssue(issues, `${path}.repeat`, 'backgroundImage.repeat must be "repeat" or "no-repeat"')
  }

  if (!isString(value.size) || !BACKGROUND_SIZE_VALUES.has(value.size)) {
    pushIssue(issues, `${path}.size`, 'backgroundImage.size must be "unset", "cover" or "contain"')
  }

  if (!isString(value.position) || !BACKGROUND_POSITION_VALUES.has(value.position)) {
    pushIssue(
      issues,
      `${path}.position`,
      'backgroundImage.position must be "top", "center", "bottom", "left" or "right"',
    )
  }
}

function validateBorderValue(value: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (value === undefined)
    return
  if (!isRecord(value)) {
    pushIssue(issues, path, 'border must be an object')
    return
  }

  validateAllowedProperties(value, path, BORDER_SIDES, issues)
  const presentSides = BORDER_SIDES.filter(side => side in value)
  if (presentSides.length === 0)
    pushIssue(issues, path, 'border must contain at least one side')

  for (const side of presentSides) {
    const sidePath = `${path}.${side}`
    const sideValue = value[side]
    if (!isRecord(sideValue)) {
      pushIssue(issues, sidePath, `border.${side} must be an object`)
      continue
    }
    validateAllowedProperties(sideValue, sidePath, ['width', 'style', 'color'], issues)
    if (!Number.isInteger(sideValue.width) || (sideValue.width as number) < 1) {
      pushIssue(issues, `${sidePath}.width`, 'border width must be a positive integer')
    }
    if (
      typeof sideValue.style !== 'string'
      || !BORDER_STYLES.includes(sideValue.style as BorderStyle)
    ) {
      pushIssue(issues, `${sidePath}.style`, 'border style must be "solid", "dashed" or "dotted"')
    }
    if (!normalizeEmailColor(sideValue.color)) {
      pushIssue(issues, `${sidePath}.color`, 'border color must be an email color')
    }
  }
}

function validateAtom(value: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'atom must be an object')
    return
  }

  if (!isString(value.id))
    pushIssue(issues, `${path}.id`, 'atom.id must be a string')

  if (!isString(value.type))
    pushIssue(issues, `${path}.type`, 'atom.type must be a string')

  if (value.hiddenOnMobile !== undefined && typeof value.hiddenOnMobile !== 'boolean') {
    pushIssue(issues, `${path}.hiddenOnMobile`, 'atom.hiddenOnMobile must be a boolean')
  }

  if (value.opacity !== undefined && normalizeOpacity(value.opacity) === undefined) {
    pushIssue(issues, `${path}.opacity`, 'atom.opacity must be an integer between 0 and 100')
  }

  if (value.type === 'text') {
    validateAllowedProperties(
      value,
      path,
      [
        'id',
        'type',
        'value',
        'widthMode',
        'paragraphSpacing',
        'borderRadius',
        'border',
        'spacing',
        'hiddenOnMobile',
        'opacity',
      ],
      issues,
    )

    if (!isString(value.value))
      pushIssue(issues, `${path}.value`, 'text atom value must be a string')

    if (value.spacing !== undefined)
      validateSpacingValue(value.spacing, `${path}.spacing`, issues)

    if (
      value.widthMode !== undefined
      && (typeof value.widthMode !== 'string' || !['fill', 'hug'].includes(value.widthMode))
    ) {
      pushIssue(issues, `${path}.widthMode`, 'text atom widthMode must be "fill" or "hug"')
    }

    if (
      value.paragraphSpacing !== undefined
      && (!isFiniteNumber(value.paragraphSpacing) || value.paragraphSpacing < 0)
    ) {
      pushIssue(
        issues,
        `${path}.paragraphSpacing`,
        'text atom paragraphSpacing must be a non-negative finite number',
      )
    }

    if (value.borderRadius !== undefined)
      validateBorderRadiusValue(value.borderRadius, `${path}.borderRadius`, issues)

    validateBorderValue(value.border, `${path}.border`, issues)

    return
  }

  if (value.type === 'button') {
    validateAllowedProperties(
      value,
      path,
      [
        'id',
        'type',
        'value',
        'link',
        'backgroundColor',
        'borderRadius',
        'border',
        'padding',
        'spacing',
        'hiddenOnMobile',
        'opacity',
      ],
      issues,
    )

    if (!isString(value.value))
      pushIssue(issues, `${path}.value`, 'button atom value must be a string')
    if (!isString(value.link))
      pushIssue(issues, `${path}.link`, 'button atom link must be a string')
    if (!normalizeEmailColor(value.backgroundColor)) {
      pushIssue(
        issues,
        `${path}.backgroundColor`,
        'button atom backgroundColor must be an email color',
      )
    }
    validateBorderRadiusValue(value.borderRadius, `${path}.borderRadius`, issues)
    validateSpacingTuple(value.padding, path, issues, 'padding')

    if (value.spacing !== undefined)
      validateSpacingValue(value.spacing, `${path}.spacing`, issues)

    validateBorderValue(value.border, `${path}.border`, issues)

    return
  }

  if (value.type === 'divider') {
    validateAllowedProperties(
      value,
      path,
      ['id', 'type', 'color', 'height', 'spacing', 'hiddenOnMobile', 'opacity'],
      issues,
    )

    if (!normalizeEmailColor(value.color))
      pushIssue(issues, `${path}.color`, 'divider atom color must be an email color')
    if (!isFiniteNumber(value.height)) {
      pushIssue(issues, `${path}.height`, 'divider atom height must be a finite number')
    }

    if (value.spacing !== undefined)
      validateSpacingValue(value.spacing, `${path}.spacing`, issues)

    return
  }

  if (value.type === 'image') {
    validateAllowedProperties(
      value,
      path,
      [
        'id',
        'type',
        'src',
        'link',
        'alt',
        'width',
        'height',
        'borderRadius',
        'border',
        'spacing',
        'hiddenOnMobile',
        'opacity',
      ],
      issues,
    )

    if (!isString(value.src))
      pushIssue(issues, `${path}.src`, 'image atom src must be a string')

    if (!isString(value.link)) {
      pushIssue(issues, `${path}.link`, 'image atom link must be a string')
    }

    if (!isString(value.alt)) {
      pushIssue(issues, `${path}.alt`, 'image atom alt must be a string')
    }

    if (value.width !== undefined && !isFiniteNumber(value.width)) {
      pushIssue(issues, `${path}.width`, 'image atom width must be a finite number')
    }

    if (value.height !== undefined && !isFiniteNumber(value.height)) {
      pushIssue(issues, `${path}.height`, 'image atom height must be a finite number')
    }

    if (value.borderRadius !== undefined)
      validateBorderRadiusValue(value.borderRadius, `${path}.borderRadius`, issues)

    if (value.spacing !== undefined)
      validateSpacingValue(value.spacing, `${path}.spacing`, issues)

    validateBorderValue(value.border, `${path}.border`, issues)

    return
  }

  validateAllowedProperties(
    value,
    path,
    ['id', 'type', 'spacing', 'hiddenOnMobile', 'opacity'],
    issues,
  )

  pushIssue(issues, `${path}.type`, 'Unsupported atom type')
}

function validateCellNode(value: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'cell must be an object')
    return
  }

  validateAllowedProperties(value, path, ['id', 'settings', 'children', 'atoms', 'rows'], issues)

  if ('atoms' in value)
    pushIssue(issues, `${path}.atoms`, 'Legacy cell.atoms is not supported; use cell.children')
  if ('rows' in value)
    pushIssue(issues, `${path}.rows`, 'Legacy cell.rows is not supported; use cell.children')

  if (!isString(value.id))
    pushIssue(issues, `${path}.id`, 'cell.id must be a string')

  if (!isRecord(value.settings)) {
    pushIssue(issues, `${path}.settings`, 'cell.settings must be an object')
  }
  else {
    validateAllowedProperties(
      value.settings,
      `${path}.settings`,
      [
        'spacing',
        'backgroundColor',
        'backgroundImage',
        'borderRadius',
        'border',
        'link',
        'hiddenOnMobile',
        'verticalAlign',
        'horizontalAlign',
        'width',
        'height',
        'collapseOnMobile',
        'opacity',
      ],
      issues,
    )

    validateSpacingValue(value.settings.spacing, `${path}.settings.spacing`, issues)

    if (!normalizeEmailColor(value.settings.backgroundColor, { allowTransparent: true })) {
      pushIssue(
        issues,
        `${path}.settings.backgroundColor`,
        'cell.settings.backgroundColor must be an email color',
      )
    }

    if (
      !isString(value.settings.verticalAlign)
      || !['top', 'middle', 'bottom'].includes(value.settings.verticalAlign)
    ) {
      pushIssue(
        issues,
        `${path}.settings.verticalAlign`,
        'cell.settings.verticalAlign must be "top", "middle" or "bottom"',
      )
    }

    if (
      value.settings.horizontalAlign !== undefined
      && (!isString(value.settings.horizontalAlign)
        || !['left', 'center', 'right'].includes(value.settings.horizontalAlign))
    ) {
      pushIssue(
        issues,
        `${path}.settings.horizontalAlign`,
        'cell.settings.horizontalAlign must be "left", "center" or "right"',
      )
    }

    if (value.settings.link !== undefined && !isString(value.settings.link)) {
      pushIssue(issues, `${path}.settings.link`, 'cell.settings.link must be a string')
    }

    if (
      value.settings.hiddenOnMobile !== undefined
      && typeof value.settings.hiddenOnMobile !== 'boolean'
    ) {
      pushIssue(
        issues,
        `${path}.settings.hiddenOnMobile`,
        'cell.settings.hiddenOnMobile must be a boolean',
      )
    }

    if (value.settings.collapseOnMobile !== undefined) {
      pushIssue(
        issues,
        `${path}.settings.collapseOnMobile`,
        'cell.settings.collapseOnMobile is no longer supported. Use row.settings.collapseOnMobile',
      )
    }

    if (value.settings.width !== undefined && !isFiniteNumber(value.settings.width)) {
      pushIssue(issues, `${path}.settings.width`, 'cell.settings.width must be a number')
    }

    if (value.settings.height !== undefined && !isFiniteNumber(value.settings.height)) {
      pushIssue(issues, `${path}.settings.height`, 'cell.settings.height must be a number')
    }

    validateBackgroundImageValue(
      value.settings.backgroundImage,
      `${path}.settings.backgroundImage`,
      issues,
    )
    if (value.settings.borderRadius !== undefined) {
      validateBorderRadiusValue(
        value.settings.borderRadius,
        `${path}.settings.borderRadius`,
        issues,
      )
    }
    validateBorderValue(value.settings.border, `${path}.settings.border`, issues)
    if (
      value.settings.opacity !== undefined
      && normalizeOpacity(value.settings.opacity) === undefined
    ) {
      pushIssue(
        issues,
        `${path}.settings.opacity`,
        'cell.settings.opacity must be an integer between 0 and 100',
      )
    }
  }

  if (!Array.isArray(value.children)) {
    pushIssue(issues, `${path}.children`, 'cell.children must be an array')
    return
  }

  value.children.forEach((child, childIndex) => {
    const childPath = `${path}.children[${childIndex}]`
    if (isRecord(child) && child.type === 'row')
      validateRowNode(child, childPath, issues)
    else validateAtom(child, childPath, issues)
  })
}

function validateRowNode(value: unknown, path: string, issues: TemplateValidationIssue[]) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'row must be an object')
    return
  }

  validateAllowedProperties(value, path, ['id', 'type', 'settings', 'cells'], issues)

  if (!isString(value.id))
    pushIssue(issues, `${path}.id`, 'row.id must be a string')

  if (value.type !== 'row')
    pushIssue(issues, `${path}.type`, 'row.type must be "row"')

  if (!isRecord(value.settings)) {
    pushIssue(issues, `${path}.settings`, 'row.settings must be an object')
  }
  else {
    validateAllowedProperties(
      value.settings,
      `${path}.settings`,
      [
        'spacing',
        'backgroundColor',
        'backgroundImage',
        'borderRadius',
        'border',
        'hiddenOnMobile',
        'collapseOnMobile',
        'height',
        'gap',
        'widthMode',
        'opacity',
      ],
      issues,
    )

    validateSpacingValue(value.settings.spacing, `${path}.settings.spacing`, issues)

    if (!normalizeEmailColor(value.settings.backgroundColor, { allowTransparent: true })) {
      pushIssue(
        issues,
        `${path}.settings.backgroundColor`,
        'row.settings.backgroundColor must be an email color',
      )
    }

    if (value.settings.height !== undefined && !isFiniteNumber(value.settings.height)) {
      pushIssue(issues, `${path}.settings.height`, 'row.settings.height must be a number')
    }

    if (!isFiniteNumber(value.settings.gap)) {
      pushIssue(issues, `${path}.settings.gap`, 'row.settings.gap must be a number')
    }

    if (
      !isString(value.settings.widthMode)
      || !['fill', 'hug'].includes(value.settings.widthMode)
    ) {
      pushIssue(
        issues,
        `${path}.settings.widthMode`,
        'row.settings.widthMode must be "fill" or "hug"',
      )
    }

    if (
      value.settings.hiddenOnMobile !== undefined
      && typeof value.settings.hiddenOnMobile !== 'boolean'
    ) {
      pushIssue(
        issues,
        `${path}.settings.hiddenOnMobile`,
        'row.settings.hiddenOnMobile must be a boolean',
      )
    }

    if (
      value.settings.collapseOnMobile !== undefined
      && typeof value.settings.collapseOnMobile !== 'boolean'
    ) {
      pushIssue(
        issues,
        `${path}.settings.collapseOnMobile`,
        'row.settings.collapseOnMobile must be a boolean',
      )
    }

    validateBackgroundImageValue(
      value.settings.backgroundImage,
      `${path}.settings.backgroundImage`,
      issues,
    )
    if (value.settings.borderRadius !== undefined) {
      validateBorderRadiusValue(
        value.settings.borderRadius,
        `${path}.settings.borderRadius`,
        issues,
      )
    }
    validateBorderValue(value.settings.border, `${path}.settings.border`, issues)
    if (
      value.settings.opacity !== undefined
      && normalizeOpacity(value.settings.opacity) === undefined
    ) {
      pushIssue(
        issues,
        `${path}.settings.opacity`,
        'row.settings.opacity must be an integer between 0 and 100',
      )
    }
  }

  if (!Array.isArray(value.cells)) {
    pushIssue(issues, `${path}.cells`, 'row.cells must be an array')
    return
  }

  value.cells.forEach((cell, cellIndex) => {
    validateCellNode(cell, `${path}.cells[${cellIndex}]`, issues)
  })
}

function validateCanvasBlockInstance(
  value: UnknownRecord,
  path: string,
  issues: TemplateValidationIssue[],
) {
  validateAllowedProperties(value, path, ['id', 'version', 'block'], issues)

  if (!isRecord(value.block)) {
    pushIssue(issues, `${path}.block`, 'block must be an object')
    return
  }

  const block = value.block

  validateAllowedProperties(block, `${path}.block`, ['id', 'label', 'settings', 'rows'], issues)

  if (!isString(block.id))
    pushIssue(issues, `${path}.block.id`, 'block.id must be a string')
  if (!isString(block.label))
    pushIssue(issues, `${path}.block.label`, 'block.label must be a string')

  if (!isRecord(block.settings)) {
    pushIssue(issues, `${path}.block.settings`, 'block.settings must be an object')
  }
  else {
    validateAllowedProperties(
      block.settings,
      `${path}.block.settings`,
      ['spacing', 'backgroundColor', 'backgroundImage', 'borderRadius', 'border', 'opacity'],
      issues,
    )

    validateSpacingValue(block.settings.spacing, `${path}.block.settings.spacing`, issues)

    if (!normalizeEmailColor(block.settings.backgroundColor, { allowTransparent: true })) {
      pushIssue(
        issues,
        `${path}.block.settings.backgroundColor`,
        'block.settings.backgroundColor must be an email color',
      )
    }

    validateBackgroundImageValue(
      block.settings.backgroundImage,
      `${path}.block.settings.backgroundImage`,
      issues,
    )
    if (block.settings.borderRadius !== undefined) {
      validateBorderRadiusValue(
        block.settings.borderRadius,
        `${path}.block.settings.borderRadius`,
        issues,
      )
    }
    validateBorderValue(block.settings.border, `${path}.block.settings.border`, issues)
    if (
      block.settings.opacity !== undefined
      && normalizeOpacity(block.settings.opacity) === undefined
    ) {
      pushIssue(
        issues,
        `${path}.block.settings.opacity`,
        'block.settings.opacity must be an integer between 0 and 100',
      )
    }
  }

  if (!Array.isArray(block.rows)) {
    pushIssue(issues, `${path}.block.rows`, 'block.rows must be an array')
    return
  }

  block.rows.forEach((row, rowIndex) => {
    validateRowNode(row, `${path}.block.rows[${rowIndex}]`, issues)
  })
}

function _validateTool(
  value: unknown,
  path: string,
  issues: TemplateValidationIssue[],
  options: {
    requireGroup: boolean
    groupIds: Set<string>
    keysByGroup: Map<string, Set<string>>
  },
) {
  if (!isRecord(value)) {
    pushIssue(issues, path, 'tool must be an object')
    return
  }

  if (!isString(value.id))
    pushIssue(issues, `${path}.id`, 'tool.id must be a string')

  if (!isString(value.key))
    pushIssue(issues, `${path}.key`, 'tool.key must be a string')

  if (!isString(value.label))
    pushIssue(issues, `${path}.label`, 'tool.label must be a string')

  if (!isString(value.type) || !TOOL_TYPES.has(value.type)) {
    pushIssue(issues, `${path}.type`, 'tool.type is unsupported')
  }

  if (!('value' in value))
    pushIssue(issues, `${path}.value`, 'tool.value is required')

  if (options.requireGroup) {
    if (!isString(value.groupId) || !value.groupId)
      pushIssue(issues, `${path}.groupId`, 'Top-level tool.groupId is required')

    if (!isString(value.groupRole) || !value.groupRole) {
      pushIssue(issues, `${path}.groupRole`, 'Top-level tool.groupRole is required')
    }

    if (isString(value.groupId) && isString(value.key)) {
      options.groupIds.add(value.groupId)
      const keys = options.keysByGroup.get(value.groupId) || new Set<string>()
      if (keys.has(value.key)) {
        pushIssue(
          issues,
          `${path}.key`,
          `Duplicate tool.key "${value.key}" inside group "${value.groupId}"`,
        )
      }
      keys.add(value.key)
      options.keysByGroup.set(value.groupId, keys)
    }
  }

  if (value.type !== 'multi' && value.type !== 'columns')
    return

  if (!Array.isArray(value.value)) {
    pushIssue(issues, `${path}.value`, 'multi/columns tool value must be an array')
    return
  }

  value.value.forEach((item, index) => {
    const itemPath = `${path}.value[${index}]`
    if (!isRecord(item)) {
      pushIssue(issues, itemPath, 'multi/columns item must be an object')
      return
    }

    if (!isString(item.id))
      pushIssue(issues, `${itemPath}.id`, 'multi/columns item id must be a string')

    if (!Array.isArray(item.tools)) {
      pushIssue(issues, `${itemPath}.tools`, 'multi/columns item tools must be an array')
      return
    }

    item.tools.forEach((child, childIndex) => {
      _validateTool(child, `${itemPath}.tools[${childIndex}]`, issues, {
        ...options,
        requireGroup: false,
      })
    })
  })
}

function normalizeTextStyleColors(value: string) {
  return value.replace(/style=(['"])(.*?)\1/gi, (_attribute, quote: string, style: string) => {
    const declarations = splitCssDeclarations(style).flatMap((declaration) => {
      const parsed = splitCssProperty(declaration)
      if (!parsed || !['color', 'background-color'].includes(parsed.property.toLowerCase()))
        return declaration
      const color = normalizeEmailColor(parsed.value)
      return color ? `${parsed.property}:${color}` : []
    })
    return declarations.length > 0 ? `style=${quote}${declarations.join(';')}${quote}` : ''
  })
}

export function sanitizeTextEditorHtml(value: string) {
  return sanitizeHtmlLib(normalizeTextStyleColors(value), EMAIL_TEXT_SANITIZE_OPTIONS)
}

export function sanitizeButtonEditorHtml(value: string) {
  return sanitizeHtmlLib(normalizeTextStyleColors(value), EMAIL_BUTTON_SANITIZE_OPTIONS)
}

function _sanitizeTools(tools: Tool[]): Tool[] {
  return tools.map((tool) => {
    if (tool.type === 'textEditor') {
      return {
        ...tool,
        value: sanitizeTextEditorHtml(tool.value),
      }
    }

    if (tool.type === 'multi' || tool.type === 'columns') {
      return {
        ...tool,
        value: tool.value.map((item: ToolCollectionItem) => ({
          ...item,
          tools: _sanitizeTools(item.tools),
        })),
      }
    }

    return tool
  })
}

function sanitizeAtoms(atoms: Atom[]): Atom[] {
  return atoms.map((atom) => {
    if (atom.type === 'text') {
      return {
        id: atom.id,
        type: atom.type,
        value: sanitizeTextEditorHtml(atom.value),
        ...(atom.widthMode === 'fill' || atom.widthMode === 'hug'
          ? { widthMode: atom.widthMode }
          : {}),
        ...(isFiniteNumber(atom.paragraphSpacing) && atom.paragraphSpacing >= 0
          ? { paragraphSpacing: atom.paragraphSpacing }
          : {}),
        spacing: atom.spacing,
        hiddenOnMobile: toOptionalBoolean(atom.hiddenOnMobile),
        ...sanitizeOpacityProperty(atom.opacity),
        ...sanitizeBorderRadiusProperty(atom.borderRadius),
        ...sanitizeBorderProperty(atom.border),
      }
    }

    if (atom.type === 'image') {
      const { border: _border, borderRadius: _borderRadius, opacity: _opacity, ...image } = atom
      return {
        ...image,
        hiddenOnMobile: toOptionalBoolean(atom.hiddenOnMobile),
        ...sanitizeOpacityProperty(atom.opacity),
        src: typeof atom.src === 'string' ? atom.src : '',
        link: typeof atom.link === 'string' ? atom.link : '',
        alt: typeof atom.alt === 'string' ? atom.alt : '',
        width: isFiniteNumber(atom.width) && atom.width > 0 ? atom.width : undefined,
        height: isFiniteNumber(atom.height) && atom.height > 0 ? atom.height : undefined,
        ...sanitizeBorderRadiusProperty(atom.borderRadius),
        ...sanitizeBorderProperty(atom.border),
      }
    }

    if (atom.type === 'button') {
      const { border: _border, opacity: _opacity, ...button } = atom
      return {
        ...button,
        value: sanitizeButtonEditorHtml(atom.value),
        backgroundColor: normalizeEmailColor(atom.backgroundColor)!,
        borderRadius: normalizeBorderRadiusValue(atom.borderRadius)!,
        hiddenOnMobile: toOptionalBoolean(atom.hiddenOnMobile),
        ...sanitizeOpacityProperty(atom.opacity),
        ...sanitizeBorderProperty(atom.border),
      }
    }

    if (atom.type === 'divider') {
      const { opacity: _opacity, ...divider } = atom
      return {
        ...divider,
        color: normalizeEmailColor(atom.color)!,
        hiddenOnMobile: toOptionalBoolean(atom.hiddenOnMobile),
        ...sanitizeOpacityProperty(atom.opacity),
      }
    }

    return atom
  })
}

function sanitizeOpacityProperty(opacity: unknown): { opacity?: number } {
  const normalized = normalizeOpacity(opacity)
  return normalized === undefined || normalized === 100 ? {} : { opacity: normalized }
}

function sanitizeBorderProperty(border: unknown): {
  border?: ReturnType<typeof normalizeBorderValue>
} {
  const normalized = normalizeBorderValue(border)
  return normalized ? { border: normalized } : {}
}

function sanitizeBorderRadiusProperty(borderRadius: unknown): {
  borderRadius?: ReturnType<typeof normalizeBorderRadiusValue>
} {
  const normalized = normalizeBorderRadiusValue(borderRadius)
  return normalized ? { borderRadius: normalized } : {}
}

function sanitizeCellNodes(cells: CellNode[]): CellNode[] {
  return cells.map((cell) => {
    const {
      border: _border,
      borderRadius: _borderRadius,
      opacity: _opacity,
      ...cellSettings
    } = cell.settings
    const settings = {
      ...cellSettings,
      backgroundColor: normalizeEmailColor(cell.settings.backgroundColor, {
        allowTransparent: true,
      })!,
      link: typeof cell.settings?.link === 'string' ? cell.settings.link : undefined,
      hiddenOnMobile: toOptionalBoolean(cell.settings?.hiddenOnMobile),
      ...sanitizeBorderRadiusProperty(cell.settings?.borderRadius),
      ...sanitizeBorderProperty(cell.settings?.border),
      ...sanitizeOpacityProperty(cell.settings?.opacity),
    }

    // Hard-drop legacy per-cell collapse to keep exported schema clean.
    delete (settings as Record<string, unknown>).collapseOnMobile

    return {
      id: cell.id,
      settings,
      children: cell.children.map(child =>
        child.type === 'row' ? sanitizeRowNodes([child])[0]! : sanitizeAtoms([child])[0]!,
      ),
    }
  })
}

function sanitizeRowNodes(rows: RowNode[]): RowNode[] {
  return rows.map((row) => {
    const {
      border: _border,
      borderRadius: _borderRadius,
      opacity: _opacity,
      ...rowSettings
    } = row.settings
    return {
      id: row.id,
      type: 'row',
      settings: {
        ...rowSettings,
        backgroundColor: normalizeEmailColor(row.settings.backgroundColor, {
          allowTransparent: true,
        })!,
        hiddenOnMobile: toOptionalBoolean(row.settings?.hiddenOnMobile),
        collapseOnMobile:
          typeof row.settings?.collapseOnMobile === 'boolean'
            ? row.settings.collapseOnMobile
            : true,
        widthMode: row.settings?.widthMode === 'hug' ? 'hug' : 'fill',
        ...sanitizeBorderRadiusProperty(row.settings?.borderRadius),
        ...sanitizeBorderProperty(row.settings?.border),
        ...sanitizeOpacityProperty(row.settings?.opacity),
      },
      cells: sanitizeCellNodes(row.cells),
    }
  })
}

function sanitizeBlock(block: BlockNode): BlockNode {
  const {
    border: _border,
    borderRadius: _borderRadius,
    opacity: _opacity,
    ...blockSettings
  } = block.settings
  return {
    ...block,
    settings: {
      ...blockSettings,
      backgroundColor: normalizeEmailColor(block.settings.backgroundColor, {
        allowTransparent: true,
      })!,
      ...sanitizeBorderRadiusProperty(block.settings?.borderRadius),
      ...sanitizeBorderProperty(block.settings?.border),
      ...sanitizeOpacityProperty(block.settings?.opacity),
    },
    rows: sanitizeRowNodes(block.rows),
  }
}

function sanitizeTemplatePayload(payload: TemplateExportV1): TemplateExportV1 {
  const sanitized = clone<TemplateExportV1>(payload)

  sanitized.editor.general.background.color = normalizeEmailColor(
    sanitized.editor.general.background.color,
  )!

  sanitized.canvas.components = sanitized.canvas.components.map((component) => {
    return {
      ...component,
      block: sanitizeBlock(component.block),
    }
  })

  return sanitized
}

function validateTemplatePayload(
  value: unknown,
  issues: TemplateValidationIssue[],
  options: ParseTemplateExportPayloadOptions,
) {
  if (!isRecord(value)) {
    pushIssue(issues, '$', 'Payload must be an object')
    return
  }

  if (value.version !== TEMPLATE_EXPORT_VERSION) {
    const received
      = typeof value.version === 'number' || typeof value.version === 'string'
        ? String(value.version)
        : 'missing'
    pushIssue(
      issues,
      '$.version',
      `Unsupported template version ${received}. Expected ${TEMPLATE_EXPORT_VERSION}`,
    )
    return
  }

  validateAllowedProperties(value, '$', ['version', 'meta', 'editor', 'canvas'], issues)

  if (!isRecord(value.meta)) {
    pushIssue(issues, '$.meta', 'meta must be an object')
  }
  else {
    validateAllowedProperties(
      value.meta,
      '$.meta',
      ['id', 'title', 'createdAt', 'updatedAt', 'appVersion'],
      issues,
    )

    if (!isString(value.meta.id))
      pushIssue(issues, '$.meta.id', 'meta.id must be a string')
    if (!isString(value.meta.title))
      pushIssue(issues, '$.meta.title', 'meta.title must be a string')
    if (!isString(value.meta.createdAt))
      pushIssue(issues, '$.meta.createdAt', 'meta.createdAt must be a string')
    if (!isString(value.meta.updatedAt))
      pushIssue(issues, '$.meta.updatedAt', 'meta.updatedAt must be a string')
    if (value.meta.appVersion !== undefined && !isString(value.meta.appVersion)) {
      pushIssue(issues, '$.meta.appVersion', 'meta.appVersion must be a string')
    }
  }

  if (!isRecord(value.editor)) {
    pushIssue(issues, '$.editor', 'editor must be an object')
  }
  else {
    validateAllowedProperties(value.editor, '$.editor', ['general'], issues)
    validateGeneral(value.editor.general, '$.editor.general', issues)
  }

  if (!isRecord(value.canvas)) {
    pushIssue(issues, '$.canvas', 'canvas must be an object')
    return
  }

  validateAllowedProperties(value.canvas, '$.canvas', ['components'], issues)

  if (!Array.isArray(value.canvas.components)) {
    pushIssue(issues, '$.canvas.components', 'canvas.components must be an array')
    return
  }

  const maxComponents = options.maxComponents || TEMPLATE_MAX_COMPONENTS
  if (value.canvas.components.length > maxComponents) {
    pushIssue(issues, '$.canvas.components', `Too many components. Limit is ${maxComponents}`)
  }

  value.canvas.components.forEach((component, index) => {
    const currentPath = `$.canvas.components[${index}]`

    if (!isRecord(component)) {
      pushIssue(issues, currentPath, 'component must be an object')
      return
    }

    if (!isString(component.id))
      pushIssue(issues, `${currentPath}.id`, 'component.id must be a string')

    if (component.version !== TEMPLATE_EXPORT_VERSION) {
      pushIssue(
        issues,
        `${currentPath}.version`,
        `Only block-v${TEMPLATE_EXPORT_VERSION} components are supported (component.version must be ${TEMPLATE_EXPORT_VERSION})`,
      )
      return
    }

    validateCanvasBlockInstance(component, currentPath, issues)
  })
}

function _remapToolIds(tools: Tool[]): Tool[] {
  return tools.map((tool) => {
    if (tool.type === 'multi' || tool.type === 'columns') {
      return {
        ...tool,
        id: nanoid(8),
        value: tool.value.map((item: ToolCollectionItem) => ({
          ...item,
          id: nanoid(8),
          tools: _remapToolIds(item.tools),
        })),
      }
    }

    return {
      ...tool,
      id: nanoid(8),
    }
  })
}

function remapAtomIds(atoms: Atom[]): Atom[] {
  return atoms.map(atom => ({
    ...atom,
    id: nanoid(8),
  }))
}

function remapCellNodeIds(cells: CellNode[]): CellNode[] {
  return cells.map(cell => ({
    ...cell,
    id: nanoid(8),
    children: cell.children.map(child =>
      child.type === 'row' ? remapRowNodeIds([child])[0]! : remapAtomIds([child])[0]!,
    ),
  }))
}

function remapRowNodeIds(rows: RowNode[]): RowNode[] {
  return rows.map(row => ({
    ...row,
    id: nanoid(8),
    cells: remapCellNodeIds(row.cells),
  }))
}

function remapBlockIds(block: BlockNode): BlockNode {
  return {
    ...block,
    id: nanoid(8),
    rows: remapRowNodeIds(block.rows),
  }
}

export function createRuntimeComponents(components: CanvasBlockInstance[]) {
  return components.map((component) => {
    return {
      ...component,
      id: nanoid(8),
      block: remapBlockIds(component.block),
    }
  })
}

export function createTemplateExportPayload(
  options: CreateTemplateExportPayloadOptions,
): TemplateExportV1 {
  return {
    version: TEMPLATE_EXPORT_VERSION,
    meta: createTemplateMeta(options.title),
    editor: {
      general: clone(options.general),
    },
    canvas: {
      components: clone(options.installed),
    },
  }
}

function checkJsonSize(
  raw: string,
  options: ParseTemplateExportPayloadOptions,
): TemplateValidationIssue | undefined {
  const maxJsonBytes = options.maxJsonBytes || TEMPLATE_MAX_JSON_BYTES
  if (raw.length > maxJsonBytes || new TextEncoder().encode(raw).length > maxJsonBytes) {
    return {
      path: '$',
      message: `JSON is too large. Limit is ${maxJsonBytes} bytes`,
    }
  }
}

function validateAndSanitizeTemplate(
  payload: unknown,
  options: ParseTemplateExportPayloadOptions,
): ParseTemplateExportPayloadResult {
  const issues: TemplateValidationIssue[] = []
  validateTemplatePayload(payload, issues, options)

  if (issues.length)
    return { issues }

  return {
    issues,
    payload: sanitizeTemplatePayload(payload as TemplateExportV1),
  }
}

export function parseTemplateExportPayload(
  payload: unknown,
  options: ParseTemplateExportPayloadOptions = {},
): ParseTemplateExportPayloadResult {
  let raw: string | undefined
  try {
    raw = options.raw ?? JSON.stringify(payload)
  }
  catch {
    return { issues: [{ path: '$', message: 'Payload must be serializable as JSON' }] }
  }

  if (raw !== undefined) {
    const sizeIssue = checkJsonSize(raw, options)
    if (sizeIssue)
      return { issues: [sizeIssue] }
  }

  return validateAndSanitizeTemplate(payload, options)
}

export function parseTemplateExportJson(
  raw: string,
  options: Omit<ParseTemplateExportPayloadOptions, 'raw'> = {},
): ParseTemplateExportPayloadResult {
  const sizeIssue = checkJsonSize(raw, options)
  if (sizeIssue)
    return { issues: [sizeIssue] }

  try {
    return validateAndSanitizeTemplate(JSON.parse(raw), options)
  }
  catch {
    return { issues: [{ path: '$', message: 'Invalid JSON format' }] }
  }
}
