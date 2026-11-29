import { NextResponse } from 'next/server'
import prisma from '@/lib/server/db'
import { requireStaffRole, AuthError } from '@/lib/server/auth-guard'
import { verifyCsrfOrigin } from '@/lib/server/csrf'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const CreateTagSchema = z.object({
  name: z.string().trim().min(2, 'Nama tag minimal 2 karakter').max(30, 'Nama tag maksimal 30 karakter'),
  dimension: z.enum(['MOOD', 'FLAVOR', 'FORMAT'], {
    errorMap: () => ({ message: 'Dimensi tag harus MOOD, FLAVOR, atau FORMAT.' }),
  }),
})

export async function GET(request: Request) {
  try {
    await requireStaffRole(['ADMIN'], request)
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.code, message: err.message }, { status: err.status })
    }
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'Akses ditolak.' }, { status: 401 })
  }

  const tags = await prisma.tag.findMany({
    orderBy: [{ dimension: 'asc' }, { name: 'asc' }],
  })

  return NextResponse.json({
    success: true,
    data: tags.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      dimension: t.dimension,
    })),
  })
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json(
      { error: 'CSRF_REJECTED', message: 'Permintaan ditolak: Origin tidak sah.' },
      { status: 403 }
    )
  }

  let staff
  try {
    staff = await requireStaffRole(['ADMIN'], request)
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.code, message: err.message }, { status: err.status })
    }
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'Akses ditolak.' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'BAD_REQUEST', message: 'Payload JSON tidak valid.' },
      { status: 400 }
    )
  }

  const parsed = CreateTagSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const { name, dimension } = parsed.data
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `tag-${Date.now()}`

  try {
    // Cek apakah tag sudah ada (idempoten berdasarkan slug atau nama)
    const existing = await prisma.tag.findFirst({
      where: {
        OR: [{ slug }, { name: { equals: name, mode: 'insensitive' } }],
      },
    })

    if (existing) {
      return NextResponse.json({
        success: true,
        message: `Tag #${existing.name} sudah tersedia.`,
        data: {
          id: existing.id,
          name: existing.name,
          slug: existing.slug,
          dimension: existing.dimension,
        },
      })
    }

    const created = await prisma.tag.create({
      data: {
        name,
        slug,
        dimension,
      },
    })

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1'
    await prisma.auditLog.create({
      data: {
        staffUserId: staff.id,
        action: 'CREATE_TAG',
        details: JSON.stringify({
          tagId: created.id,
          name: created.name,
          dimension: created.dimension,
          actor: staff.username,
        }),
        ipAddress,
      },
    })

    return NextResponse.json(
      {
        success: true,
        message: `Tag preferensi #${created.name} berhasil ditambahkan.`,
        data: {
          id: created.id,
          name: created.name,
          slug: created.slug,
          dimension: created.dimension,
        },
      },
      { status: 201 }
    )
  } catch (err) {
    console.error('Failed to create tag:', err)
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', message: 'Gagal menambahkan tag baru.' },
      { status: 500 }
    )
  }
}

