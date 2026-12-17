import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { normalizeDoc, stripUndefined, toExactDocId } from './cms-service';
import { db, handleFirestoreError, OperationType, testConnection } from './firebase';
import { sanitizeLetterHtml } from './letterhead-sanitize';
import {
  CorporateLetterDocument,
  LetterCategory,
  LetterStatus,
  LetterheadDesignConfig,
  RecipientSourceType,
} from './letterhead-types';
import { ManagementActor, writeAuditLog } from './management-service';
import { sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';

const COLLECTION = 'companyLetters';

const VALID_CATEGORIES = new Set<LetterCategory>([
  'customer',
  'supplier',
  'partner',
  'general',
  'request',
  'payment',
  'confirmation',
  'meeting',
  'custom',
]);

const VALID_RECIPIENT_TYPES = new Set<RecipientSourceType>([
  'manual',
  'customer',
  'supplier',
]);

const VALID_STATUSES = new Set<LetterStatus>(['draft', 'final']);

function cleanDesignForPersistence(design: LetterheadDesignConfig): LetterheadDesignConfig {
  const safeElements = (design.elements || []).slice(0, 60).map((el) => ({
    ...el,
    id: sanitizeSingleLine(el.id, 64) || `el_${Date.now()}`,
    label: sanitizeSingleLine(el.label, 80) || 'Element',
    text: el.text !== undefined ? sanitizePlainText(el.text, 500) : undefined,
    imageDataUrl:
      el.imageDataUrl && el.imageDataUrl.length <= 220000
        ? el.imageDataUrl
        : undefined,
  }));

  const safeLogoUrl =
    design.logo.url && design.logo.url.length <= 220000
      ? design.logo.url
      : '/assets/hi-oppa-logo.png';

  return stripUndefined({
    ...design,
    templateName: sanitizeSingleLine(design.templateName, 80) || 'Custom Letterhead',
    company: {
      brandName: sanitizeSingleLine(design.company.brandName, 120),
      legalName: sanitizeSingleLine(design.company.legalName, 160),
      tagline: sanitizeSingleLine(design.company.tagline, 180),
      description: sanitizeSingleLine(design.company.description, 240),
      registrationNo: sanitizeSingleLine(design.company.registrationNo, 80),
      address: sanitizePlainText(design.company.address, 260),
      phone: sanitizeSingleLine(design.company.phone, 60),
      secondaryPhone: sanitizeSingleLine(design.company.secondaryPhone, 60),
      email: sanitizeSingleLine(design.company.email, 160),
      website: sanitizeSingleLine(design.company.website, 160),
      socialLinksText: sanitizeSingleLine(design.company.socialLinksText, 180),
      extraContactInfo: sanitizePlainText(design.company.extraContactInfo, 220),
    },
    logo: {
      ...design.logo,
      url: safeLogoUrl,
    },
    footerBlock: {
      ...design.footerBlock,
      customFooterNote: sanitizePlainText(design.footerBlock.customFooterNote, 240),
    },
    elements: safeElements,
  }) as LetterheadDesignConfig;
}

export function subscribeSavedLetters(
  callback: (letters: CorporateLetterDocument[]) => void,
  onError?: (message: string) => void
): () => void {
  void testConnection();
  const q = query(
    collection(db, COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        normalizeDoc<CorporateLetterDocument>(snap.data(), snap.id)
      );
      callback(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION);
      } catch (err) {
        onError?.(toSafeUserMessage(err, 'Unable to load saved letters.'));
      }
    }
  );
}

export async function saveCompanyLetter(
  input: CorporateLetterDocument,
  actor: ManagementActor
): Promise<CorporateLetterDocument> {
  const isExisting = Boolean(input.id && input.id.trim());
  const letterId = isExisting
    ? toExactDocId(input.id) || `ltr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    : `ltr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const docRef = doc(db, COLLECTION, letterId);
  const category: LetterCategory = VALID_CATEGORIES.has(input.category)
    ? input.category
    : 'general';
  const recipientSourceType: RecipientSourceType = VALID_RECIPIENT_TYPES.has(
    input.recipientSourceType
  )
    ? input.recipientSourceType
    : 'manual';
  const status: LetterStatus = VALID_STATUSES.has(input.status) ? input.status : 'draft';

  const cleanBodyHtml = sanitizeLetterHtml(input.bodyHtml).slice(0, 60000);
  const cleanSignatureUrl =
    input.signatureImageUrl && input.signatureImageUrl.length <= 240000
      ? input.signatureImageUrl
      : undefined;

  const cleanDesign = cleanDesignForPersistence(input.letterheadDesign);

  const actorRole: 'owner' | 'director' = actor.role === 'owner' ? 'owner' : 'director';

  const baseFields = {
    id: letterId,
    letterDate: sanitizeSingleLine(input.letterDate, 30) || new Date().toISOString().slice(0, 10),
    referenceNumber:
      sanitizeSingleLine(input.referenceNumber, 80) ||
      `HETL/LTR/${new Date().getFullYear()}/${String(Date.now()).slice(-4)}`,
    category,
    recipientSourceType,
    recipientSourceId: input.recipientSourceId
      ? sanitizeSingleLine(input.recipientSourceId, 128)
      : undefined,
    recipientName: sanitizeSingleLine(input.recipientName, 140),
    recipientCompany: sanitizeSingleLine(input.recipientCompany, 160),
    recipientAddress: sanitizePlainText(input.recipientAddress, 500),
    recipientEmail: sanitizeSingleLine(input.recipientEmail, 160),
    recipientPhone: input.recipientPhone
      ? sanitizeSingleLine(input.recipientPhone, 40)
      : undefined,
    subject: sanitizeSingleLine(input.subject, 240) || 'Official Corporate Letter',
    salutation: sanitizeSingleLine(input.salutation, 140),
    bodyHtml: cleanBodyHtml,
    closingStatement: sanitizeSingleLine(input.closingStatement, 140),
    signatoryName: sanitizeSingleLine(input.signatoryName, 140),
    signatoryDesignation: sanitizeSingleLine(input.signatoryDesignation, 140),
    signatureImageUrl: cleanSignatureUrl,
    showDateAndRef: Boolean(input.showDateAndRef),
    showRecipientBlock: Boolean(input.showRecipientBlock),
    showSignatureBlock: Boolean(input.showSignatureBlock),
    paragraphSpacingMm:
      typeof input.paragraphSpacingMm === 'number'
        ? Math.max(0, Math.min(20, input.paragraphSpacingMm))
        : 3,
    status,
    letterheadDesign: cleanDesign,
  };

  try {
    let existingSnapData: Record<string, unknown> | null = null;
    if (isExisting) {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        existingSnapData = existingSnap.data();
      }
    }

    if (existingSnapData) {
      const updatePayload = stripUndefined({
        ...baseFields,
        createdByUid:
          typeof existingSnapData.createdByUid === 'string' && existingSnapData.createdByUid
            ? existingSnapData.createdByUid
            : actor.uid,
        createdByEmail:
          typeof existingSnapData.createdByEmail === 'string' && existingSnapData.createdByEmail
            ? existingSnapData.createdByEmail
            : sanitizeSingleLine(actor.email, 160),
        createdByRole:
          existingSnapData.createdByRole === 'owner' || existingSnapData.createdByRole === 'director'
            ? existingSnapData.createdByRole
            : actorRole,
        updatedByUid: actor.uid,
        updatedByEmail: sanitizeSingleLine(actor.email, 160),
        createdAt: existingSnapData.createdAt,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(docRef, updatePayload);

      await writeAuditLog({
        actor,
        module: 'letterhead',
        action: 'update',
        entityType: 'companyLetter',
        entityId: letterId,
        summary: `Updated ${status} letter "${baseFields.subject}" (${baseFields.referenceNumber})`,
      });

      return {
        ...baseFields,
        createdByUid: String(updatePayload.createdByUid),
        createdByEmail: String(updatePayload.createdByEmail),
        createdByRole: updatePayload.createdByRole as 'owner' | 'director',
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        createdAt: input.createdAt,
        updatedAt: new Date().toISOString(),
      };
    }

    const createPayload = stripUndefined({
      ...baseFields,
      createdByUid: actor.uid,
      createdByEmail: sanitizeSingleLine(actor.email, 160),
      createdByRole: actorRole,
      updatedByUid: actor.uid,
      updatedByEmail: sanitizeSingleLine(actor.email, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(docRef, createPayload);

    await writeAuditLog({
      actor,
      module: 'letterhead',
      action: 'create',
      entityType: 'companyLetter',
      entityId: letterId,
      summary: `Saved new ${status} letter "${baseFields.subject}" (${baseFields.referenceNumber})`,
    });

    return {
      ...baseFields,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdByRole: actorRole,
      updatedByUid: actor.uid,
      updatedByEmail: actor.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      `${COLLECTION}/${letterId}`
    );
  }
}

export async function duplicateCompanyLetter(
  source: CorporateLetterDocument,
  actor: ManagementActor
): Promise<CorporateLetterDocument> {
  const copySuffix = String(Date.now()).slice(-4);
  return saveCompanyLetter(
    {
      ...source,
      id: '',
      referenceNumber: `${source.referenceNumber || 'HETL/LTR'}-COPY-${copySuffix}`.slice(0, 80),
      subject: `${source.subject || 'Letter'} (Copy)`.slice(0, 240),
      status: 'draft',
      createdAt: undefined,
      updatedAt: undefined,
      createdByUid: undefined,
      createdByEmail: undefined,
      createdByRole: undefined,
    },
    actor
  );
}

export async function deleteCompanyLetter(
  letter: CorporateLetterDocument,
  actor: ManagementActor
): Promise<void> {
  const letterId = toExactDocId(letter.id);
  try {
    await deleteDoc(doc(db, COLLECTION, letterId));
    await writeAuditLog({
      actor,
      module: 'letterhead',
      action: 'delete',
      entityType: 'companyLetter',
      entityId: letterId,
      summary: `Deleted saved letter "${letter.subject || letterId}" (${letter.referenceNumber})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTION}/${letterId}`);
  }
}
