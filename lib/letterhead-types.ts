export type LetterheadTemplateId =
  | 'modern-corporate'
  | 'minimal-professional'
  | 'geometric-business'
  | 'executive-premium'
  | 'elegant-corporate'
  | 'creative-business'
  | 'modern-minimal'
  | 'corporate-blue'
  | 'classic-professional'
  | 'luxury-business'
  | 'blank-custom';

export type LetterheadFontFamily =
  | 'Plus Jakarta Sans'
  | 'Inter'
  | 'Montserrat'
  | 'Playfair Display'
  | 'Lora'
  | 'Noto Serif KR'
  | 'Noto Sans Sinhala'
  | 'Noto Serif Sinhala';

export type HeaderLayoutStyle =
  | 'left-logo-right-contact'
  | 'dark-banner-split'
  | 'centered-crest'
  | 'diagonal-ribbon'
  | 'left-rail-clean'
  | 'layered-wedge'
  | 'heritage-ledger'
  | 'luxury-obsidian'
  | 'swiss-grid'
  | 'custom-freeform';

export type FooterLayoutStyle =
  | 'accent-band-split'
  | 'dark-bar-centered'
  | 'hairline-split'
  | 'centered-three-col'
  | 'angled-ribbon'
  | 'double-rule-classic'
  | 'minimal-left-rail'
  | 'luxury-gold-bar'
  | 'custom-freeform';

export type CustomElementKind =
  | 'rect'
  | 'triangle'
  | 'diagonal-stripe'
  | 'corner-accent'
  | 'line'
  | 'border-box'
  | 'text'
  | 'icon'
  | 'image';

export type LetterheadIconName =
  | 'phone'
  | 'mail'
  | 'map-pin'
  | 'globe'
  | 'building'
  | 'award'
  | 'shield'
  | 'sparkles';

export type CornerPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface LetterheadCustomElement {
  id: string;
  kind: CustomElementKind;
  label: string;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  rotationDeg: number;
  color: string;
  secondaryColor?: string;
  opacity: number;
  visible: boolean;
  zIndex: number;
  borderRadiusMm?: number;
  lineThicknessMm?: number;
  text?: string;
  fontSizePt?: number;
  fontWeight?: 400 | 500 | 600 | 700 | 800;
  fontFamily?: LetterheadFontFamily;
  textAlign?: 'left' | 'center' | 'right';
  iconName?: LetterheadIconName;
  imageDataUrl?: string;
  cornerPosition?: CornerPosition;
}

export interface LetterheadColorPalette {
  primary: string;
  secondary: string;
  accent: string;
  headerBg: string;
  footerBg: string;
  shapePrimary: string;
  shapeSecondary: string;
  border: string;
  divider: string;
  contactIcon: string;
  companyText: string;
  bodyText: string;
  mutedText: string;
  pageBg: string;
}

export interface LetterheadTypography {
  companyFont: LetterheadFontFamily;
  headingFont: LetterheadFontFamily;
  bodyFont: LetterheadFontFamily;
  contactFont: LetterheadFontFamily;
  companySizePt: number;
  legalSizePt: number;
  taglineSizePt: number;
  contactSizePt: number;
  bodySizePt: number;
  headingWeight: 600 | 700 | 800;
  bodyWeight: 400 | 500 | 600;
  companyItalic: boolean;
  letterSpacingPx: number;
  lineHeight: number;
  bodyAlign: 'left' | 'center' | 'right' | 'justify';
  headerAlign: 'left' | 'center' | 'right';
}

export interface LetterheadLogoBlock {
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  align: 'left' | 'center' | 'right';
  visible: boolean;
  aspectLocked: boolean;
  url: string;
  naturalAspectRatio: number;
}

export interface LetterheadCompanyBlock {
  xMm: number;
  yMm: number;
  wMm: number;
  align: 'left' | 'center' | 'right';
  visible: boolean;
  showLegalName: boolean;
  showTagline: boolean;
  showDescription: boolean;
  showRegNo: boolean;
}

export interface LetterheadContactBlock {
  xMm: number;
  yMm: number;
  wMm: number;
  align: 'left' | 'center' | 'right';
  visible: boolean;
  showIcons: boolean;
  layout: 'stacked' | 'inline' | 'two-column';
}

export interface LetterheadFooterBlock {
  xMm: number;
  yMm: number;
  wMm: number;
  align: 'left' | 'center' | 'right';
  visible: boolean;
  showAddress: boolean;
  showContact: boolean;
  showWebsite: boolean;
  showSocial: boolean;
  showRegNo: boolean;
  customFooterNote: string;
}

export interface LetterheadDividerConfig {
  visible: boolean;
  yMm: number;
  thicknessMm: number;
  insetLeftMm: number;
  insetRightMm: number;
  style: 'solid' | 'double' | 'dashed';
}

export interface LetterheadLayoutConfig {
  headerLayoutStyle: HeaderLayoutStyle;
  footerLayoutStyle: FooterLayoutStyle;
  headerHeightMm: number;
  footerHeightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  contentStartYmm: number;
  headerSpacingMm: number;
  footerSpacingMm: number;
  showPageNumbers: boolean;
  headerDivider: LetterheadDividerConfig;
  footerDivider: {
    visible: boolean;
    yMmFromBottom: number;
    thicknessMm: number;
    insetLeftMm: number;
    insetRightMm: number;
  };
  pageBorder: {
    enabled: boolean;
    insetMm: number;
    thicknessMm: number;
    doubleFrame: boolean;
  };
  watermark: {
    enabled: boolean;
    text: string;
    opacity: number;
  };
}

export interface LetterheadCompanyInfo {
  brandName: string;
  legalName: string;
  tagline: string;
  description: string;
  registrationNo: string;
  address: string;
  phone: string;
  secondaryPhone: string;
  email: string;
  website: string;
  socialLinksText: string;
  extraContactInfo: string;
}

export interface LetterheadDesignConfig {
  templateId: LetterheadTemplateId;
  templateName: string;
  colors: LetterheadColorPalette;
  typography: LetterheadTypography;
  layout: LetterheadLayoutConfig;
  company: LetterheadCompanyInfo;
  logo: LetterheadLogoBlock;
  companyBlock: LetterheadCompanyBlock;
  contactBlock: LetterheadContactBlock;
  footerBlock: LetterheadFooterBlock;
  elements: LetterheadCustomElement[];
}

export type LetterCategory =
  | 'customer'
  | 'supplier'
  | 'partner'
  | 'general'
  | 'request'
  | 'payment'
  | 'confirmation'
  | 'meeting'
  | 'custom';

export type LetterStatus = 'draft' | 'final';

export type RecipientSourceType = 'manual' | 'customer' | 'supplier';

export interface CorporateLetterDocument {
  id: string;
  letterDate: string;
  referenceNumber: string;
  category: LetterCategory;
  recipientSourceType: RecipientSourceType;
  recipientSourceId?: string;
  recipientName: string;
  recipientCompany: string;
  recipientAddress: string;
  recipientEmail: string;
  recipientPhone?: string;
  subject: string;
  salutation: string;
  bodyHtml: string;
  closingStatement: string;
  signatoryName: string;
  signatoryDesignation: string;
  signatureImageUrl?: string;
  showDateAndRef: boolean;
  showRecipientBlock: boolean;
  showSignatureBlock: boolean;
  paragraphSpacingMm?: number;
  status: LetterStatus;
  letterheadDesign: LetterheadDesignConfig;
  createdByUid?: string;
  createdByEmail?: string;
  createdByRole?: 'owner' | 'director';
  updatedByUid?: string;
  updatedByEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type SelectedCanvasTarget =
  | { kind: 'logo' }
  | { kind: 'company' }
  | { kind: 'contact' }
  | { kind: 'footer' }
  | { kind: 'element'; id: string }
  | null;
