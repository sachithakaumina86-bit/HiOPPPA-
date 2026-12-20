import { NextRequest, NextResponse } from 'next/server';
import {
  DATA_PROTECTION_MODULES,
  evaluateRecordProtection,
  isValidDataProtectionModuleKey,
  resolveOriginalStatus,
  resolveRecordCode,
  resolveRecordDisplayName,
} from '@/lib/data-protection-config';
import {
  actorHasModulePermission,
  authenticateDataProtectionActor,
  checkRecordDependencies,
  defaultDataProtectionRestStore,
  executeArchiveRecord,
  executeCreateBackupExport,
  executePermanentDeleteRecord,
  executeRestoreRecord,
  queryDataProtectionOverview,
  VALID_DP_DOC_ID_RE,
} from '@/lib/data-protection-server';
import { sanitizeSingleLine, toSafeUserMessage } from '@/lib/security';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const authOutcome = await authenticateDataProtectionActor(req);
  if (!authOutcome.ok) {
    return NextResponse.json({ error: authOutcome.error }, { status: authOutcome.status });
  }
  const actor = authOutcome.actor;
  if (actor.role !== 'owner' && !actorHasModulePermission(actor, 'dataProtection', 'view')) {
    return NextResponse.json(
      { error: 'You do not have permission to open the Data Protection Center.' },
      { status: 403 }
    );
  }

  try {
    const overview = await queryDataProtectionOverview(actor);
    return NextResponse.json({
      ok: true,
      role: actor.role,
      ...overview,
    });
  } catch (err) {
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Unable to load Data Protection overview.') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const authOutcome = await authenticateDataProtectionActor(req);
  if (!authOutcome.ok) {
    return NextResponse.json({ error: authOutcome.error }, { status: authOutcome.status });
  }
  const actor = authOutcome.actor;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = String(body.action || '');

  try {
    if (action === 'archive') {
      const result = await executeArchiveRecord(actor, {
        moduleKey: body.moduleKey,
        recordId: body.recordId,
        reason: body.reason,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, code: result.code, details: result.details },
          { status: result.status }
        );
      }
      return NextResponse.json(result);
    }

    if (action === 'restore') {
      const result = await executeRestoreRecord(actor, {
        moduleKey: body.moduleKey,
        recordId: body.recordId,
        notes: body.notes,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, code: result.code, details: result.details },
          { status: result.status }
        );
      }
      return NextResponse.json(result);
    }

    if (action === 'permanent_delete') {
      const result = await executePermanentDeleteRecord(actor, {
        moduleKey: body.moduleKey,
        recordId: body.recordId,
        deletionReason: body.deletionReason,
        confirmationRecordId: body.confirmationRecordId,
        finalConfirm: body.finalConfirm,
        backupExportId: body.backupExportId,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, code: result.code, details: result.details },
          { status: result.status }
        );
      }
      return NextResponse.json(result);
    }

    if (action === 'check_dependencies') {
      if (actor.role !== 'owner' && !actorHasModulePermission(actor, 'dataProtection', 'view')) {
        return NextResponse.json(
          { error: 'You do not have permission to inspect dependencies.' },
          { status: 403 }
        );
      }
      if (!isValidDataProtectionModuleKey(body.moduleKey)) {
        return NextResponse.json({ error: 'Invalid module selected.' }, { status: 400 });
      }
      const recordId = sanitizeSingleLine(String(body.recordId || ''), 128);
      if (!VALID_DP_DOC_ID_RE.test(recordId)) {
        return NextResponse.json({ error: 'Invalid record identifier.' }, { status: 400 });
      }
      const policy = DATA_PROTECTION_MODULES[body.moduleKey];
      if (actor.role !== 'owner' && !actorHasModulePermission(actor, policy.permissionModuleKey, 'view')) {
        return NextResponse.json(
          { error: `You do not have permission to view ${policy.label}.` },
          { status: 403 }
        );
      }
      const snap = await defaultDataProtectionRestStore.getDoc(
        actor.idToken,
        `${policy.collectionName}/${recordId}`
      );
      if (!snap.exists || !snap.data) {
        return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      }
      const result = await checkRecordDependencies(actor, body.moduleKey, recordId, snap.data);
      return NextResponse.json({ ok: true, result });
    }

    if (action === 'export_backup') {
      const result = await executeCreateBackupExport(actor, {
        moduleKey: body.moduleKey,
        format: body.format,
        includeArchived: body.includeArchived,
        purpose: body.purpose,
        targetRecordId: body.targetRecordId,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json(result);
    }

    if (action === 'list_module_records') {
      if (!isValidDataProtectionModuleKey(body.moduleKey)) {
        return NextResponse.json({ error: 'Invalid module selected.' }, { status: 400 });
      }
      const policy = DATA_PROTECTION_MODULES[body.moduleKey];
      if (actor.role !== 'owner' && !actorHasModulePermission(actor, policy.permissionModuleKey, 'view')) {
        return NextResponse.json(
          { error: `You do not have permission to view ${policy.label}.` },
          { status: 403 }
        );
      }
      const search = sanitizeSingleLine(String(body.search || ''), 100).toLowerCase();
      const rawLimit = Number(body.limit || 50);
      const safeLimit = Number.isFinite(rawLimit) ? Math.min(Math.max(10, Math.floor(rawLimit)), 200) : 50;

      const rows = await defaultDataProtectionRestStore.runQuery(actor.idToken, {
        from: [{ collectionId: policy.collectionName }],
        limit: safeLimit,
      });

      const mapped = rows
        .map((r) => {
          const displayName = resolveRecordDisplayName(body.moduleKey as typeof policy.key, r.id, r.data);
          const recordCode = resolveRecordCode(body.moduleKey as typeof policy.key, r.data);
          const status = resolveOriginalStatus(body.moduleKey as typeof policy.key, r.data);
          const evalResult = evaluateRecordProtection(body.moduleKey as typeof policy.key, r.data);
          return {
            id: r.id,
            displayName,
            recordCode,
            status,
            archived: r.data.archived === true || r.data.status === 'archived',
            protectionTier: evalResult.protectionTier,
            eligibleForArchive: evalResult.eligibleForArchive,
            protectionReason: evalResult.protectionReason,
            createdAt: typeof r.data.createdAt === 'string' ? r.data.createdAt : undefined,
          };
        })
        .filter((rec) => {
          if (!search) return true;
          return (
            rec.id.toLowerCase().includes(search) ||
            rec.displayName.toLowerCase().includes(search) ||
            (rec.recordCode || '').toLowerCase().includes(search)
          );
        });

      return NextResponse.json({
        ok: true,
        records: mapped,
        totalScanned: rows.length,
      });
    }

    return NextResponse.json({ error: 'Unsupported Data Protection action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: toSafeUserMessage(err, 'Data Protection operation failed.') },
      { status: 500 }
    );
  }
}
