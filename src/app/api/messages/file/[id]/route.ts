import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { readAttachmentBlob } from '@/lib/messages/blob-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const file = await readAttachmentBlob(id);
  if (!file) {
    return NextResponse.json({ error: 'Dosya bulunamadı.' }, { status: 404 });
  }

  const token = request.nextUrl.searchParams.get('t') || '';
  const tokenOk = Boolean(file.token && token && file.token === token);
  if (!tokenOk) {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401 });
    }
  }

  return new NextResponse(Uint8Array.from(file.buffer), {
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(file.buffer.length),
      'Content-Disposition': `inline; filename="${encodeURIComponent(file.name)}"`,
      'Cache-Control': 'private, max-age=86400',
    },
  });
}
