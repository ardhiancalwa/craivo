// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import prisma from '@/lib/server/db'
import { signStaffToken } from '@/lib/server/auth'
import { GET as getCategoriesHandler, POST as createCategoryHandler } from '@/app/api/staff/admin/categories/route'
import { GET as getModifiersHandler } from '@/app/api/staff/admin/modifiers/route'
import { POST as createMenuItemHandler } from '@/app/api/staff/admin/menu/route'
import { GET as getCustomerMenuHandler } from '@/app/api/menu/route'

describe('Website Menu Management & Customer Catalog Flow Integration Suite', () => {
  let adminToken: string
  const testRunId = Date.now().toString().slice(-6)
  const testCategoryName = `Kategori Uji ${testRunId}`
  const testCategorySlug = `uji-kat-${testRunId}`
  const testMenuName = `Menu Uji ${testRunId}`

  let createdCategoryId: string | null = null
  let createdMenuItemId: string | null = null
  let sampleModifierGroupId: string = ''

  beforeAll(async () => {
    // 0. Clean up any leftover test categories from prior aborted runs
    await prisma.category.deleteMany({
      where: {
        OR: [
          { name: { contains: 'Kategori Uji' } },
          { slug: { startsWith: 'uji-' } },
        ],
      },
    })

    // 1. Get admin staff user for authentication
    const admin = await prisma.staffUser.findFirstOrThrow({
      where: { role: 'ADMIN', isActive: true },
    })

    adminToken = await signStaffToken({
      sub: admin.id,
      username: admin.username,
      displayName: admin.displayName,
      role: admin.role,
    })

    // 2. Find an existing modifier group if available
    const modGroup = await prisma.modifierGroup.findFirst()
    if (modGroup) {
      sampleModifierGroupId = modGroup.id
    }
  })

  afterAll(async () => {
    // Teardown: Clean up created test menu item and test category
    if (createdMenuItemId) {
      await prisma.menuItemModifierGroup.deleteMany({ where: { menuItemId: createdMenuItemId } })
      await prisma.menuItemTag.deleteMany({ where: { menuItemId: createdMenuItemId } })
      await prisma.menuItem.deleteMany({ where: { id: createdMenuItemId } })
    }
    if (createdCategoryId) {
      await prisma.category.deleteMany({ where: { id: createdCategoryId } })
    }
  })

  it('Step 1: Admin fetches active categories via API and confirms master categories exist', async () => {
    const req = new Request('http://localhost:3000/api/staff/admin/categories', {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    })

    const res = await getCategoriesHandler(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(Array.isArray(json.data)).toBe(true)
    expect(json.data.length).toBeGreaterThanOrEqual(1)

    const categoryNames = json.data.map((c: { name: string }) => c.name.toLowerCase())
    expect(categoryNames.some((n: string) => n.includes('kopi') || n.includes('makanan'))).toBe(true)
  })

  it('Step 2: Admin fetches modifier/variant groups via API', async () => {
    const req = new Request('http://localhost:3000/api/staff/admin/modifiers', {
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    })

    const res = await getModifiersHandler(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(Array.isArray(json.data)).toBe(true)
  })

  it('Step 3: Admin creates a new category via API', async () => {
    const testCategoryPayload = {
      name: testCategoryName,
      slug: testCategorySlug,
      sortOrder: 99,
    }

    const req = new Request('http://localhost:3000/api/staff/admin/categories', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify(testCategoryPayload),
    })

    const res = await createCategoryHandler(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.data.name).toBe(testCategoryName)
    expect(json.data.id).toBeDefined()

    createdCategoryId = json.data.id
  })

  it('Step 4: Admin creates a new menu item using the category and modifier groups', async () => {
    expect(createdCategoryId).toBeTruthy()

    const testMenuPayload = {
      name: testMenuName,
      description: 'Minuman kopi susu istimewa untuk pengujian alur website secara otomatis.',
      price: 25000,
      categoryId: createdCategoryId!,
      modifierGroupIds: sampleModifierGroupId ? [sampleModifierGroupId] : [],
      modifierPriceOverrides: {},
      isPopular: true,
      sortOrder: 1,
      tagIds: [],
    }

    const req = new Request('http://localhost:3000/api/staff/admin/menu', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
      },
      body: JSON.stringify(testMenuPayload),
    })

    const res = await createMenuItemHandler(req)
    expect(res.status).toBe(201)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.data.name).toBe(testMenuName)
    expect(json.data.price).toBe(25000)
    expect(json.data.categoryId).toBe(createdCategoryId)

    createdMenuItemId = json.data.id
  })

  it('Step 5: Customer accesses public /api/menu and sees the new category & menu item', async () => {
    const req = new NextRequest('http://localhost:3000/api/menu')
    const res = await getCustomerMenuHandler(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.data.categories).toBeDefined()
    expect(json.data.items).toBeDefined()

    // Verifikasi kategori baru muncul di katalog publik
    const matchedCategory = json.data.categories.find((c: { id: string }) => c.id === createdCategoryId)
    expect(matchedCategory).toBeDefined()
    expect(matchedCategory.name).toBe(testCategoryName)

    // Verifikasi menu baru muncul di katalog publik
    const matchedItem = json.data.items.find((item: { id: string }) => item.id === createdMenuItemId)
    expect(matchedItem).toBeDefined()
    expect(matchedItem.name).toBe(testMenuName)
    expect(matchedItem.price).toBe(25000)
    expect(matchedItem.isAvailable).toBe(true)
  })
})
