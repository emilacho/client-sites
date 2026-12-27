/**
 * horario-todos-los-canales.test.ts · 27-dic
 *
 * Emilio (16:55 Zúrich): WhatsApp, voz y pedido fácil con el MISMO horario que la web
 * (jueves a domingo, 8:00 a 14:00, America/Guayaquil). Fuera de horario no se acepta el
 * pedido y se responde con el horario.
 *
 * El pedido fácil no crea pedidos: vuelve a cargar la canoa y el pedido sale por
 * /api/courier/order, que ya rechaza fuera de horario (pedido-local-cerrado-r184.test.ts).
 * Acá se miden los caminos que sí crean o despachan pedidos por fuera de la web.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BaseFalsa } from "./ayudas/base-falsa"

const { base, mockGetDeliveryQuote, mockCreateOrder } = vi.hoisted(() => ({
  base: { actual: null as unknown },
  mockGetDeliveryQuote: vi.fn(),
  mockCreateOrder: vi.fn(),
}))

vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: () => base.actual }))
vi.mock("@/lib/whatsapp/firma", () => ({ firmaValida: () => true, direccionVerificada: () => "x" }))
vi.mock("@/lib/llave-interna", () => ({ llamadaInterna: () => true, cabecerasInternas: () => ({}) }))
vi.mock("@/lib/courier/para-rutas", () => ({
  getDeliveryQuote: (...a: unknown[]) => mockGetDeliveryQuote(...a),
  createOrder: (...a: unknown[]) => mockCreateOrder(...a),
}))

/** Un instante en Guayaquil (UTC-5 todo el año). */
const enGuayaquil = (dia: string, hora: number, minuto = 0) =>
  new Date(`${dia}T${String(hora + 5).padStart(2, "0")}:${String(minuto).padStart(2, "0")}:00Z`)
// 30-dic miércoles · 31-dic jueves · 3-ene domingo
const MIERCOLES_12 = enGuayaquil("2026-12-30", 12)
const JUEVES_7_59 = enGuayaquil("2026-12-31", 7, 59)
const JUEVES_8_00 = enGuayaquil("2026-12-31", 8, 0)
const DOMINGO_13_59 = enGuayaquil("2027-01-03", 13, 59)
const DOMINGO_14_00 = enGuayaquil("2027-01-03", 14, 0)
const HORARIO = "jueves a domingo de 8:00 a 14:00"

let supa: BaseFalsa
const fetchOriginal = globalThis.fetch
beforeEach(() => {
  supa = new BaseFalsa()
  base.actual = supa
  globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as typeof fetch
  delete process.env.VAPI_API_KEY
})
afterEach(() => {
  vi.useRealTimers()
  globalThis.fetch = fetchOriginal
  mockGetDeliveryQuote.mockReset()
  mockCreateOrder.mockReset()
})
const congelar = (d: Date) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(d) }

describe("voz · iniciar la llamada", () => {
  const iniciar = async () => {
    const { POST } = await import("@/app/api/voice-order/initiate/route")
    return POST(new Request("http://x/api/voice-order/initiate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Ana Prueba", phone: "0991234567" }),
    }) as never)
  }

  for (const [nombre, momento] of [["miércoles 12:00", MIERCOLES_12], ["jueves 7:59", JUEVES_7_59], ["domingo 14:00", DOMINGO_14_00]] as const) {
    it(`${nombre} · no llama, no guarda nada y responde con el horario`, async () => {
      congelar(momento)
      const res = await iniciar()
      const cuerpo = await res.json()
      expect(res.status).toBe(409)
      expect(cuerpo.error).toBe("local_cerrado")
      expect(cuerpo.message).toContain(HORARIO)
      expect(supa.filas("voice_calls")).toHaveLength(0)
    })
  }

  for (const [nombre, momento] of [["jueves 8:00", JUEVES_8_00], ["domingo 13:59", DOMINGO_13_59]] as const) {
    it(`${nombre} · sigue el camino de siempre`, async () => {
      congelar(momento)
      const cuerpo = await (await iniciar()).json()
      expect(cuerpo.error).not.toBe("local_cerrado")
      expect(supa.filas("voice_calls")).toHaveLength(1)
    })
  }
})

describe("voz · confirmar el pedido al final de la llamada", () => {
  const sembrarLlamada = () =>
    supa.sembrar("voice_calls", {
      id: "llamada-1",
      customer_name: "Ana Prueba",
      customer_phone: "593991234567",
      order_id: null,
      cart_lines_extracted: { lines: [{ id: "ceviche", name: "Ceviche", qty: 1, priceUsd: 10 }], subtotalUsd: 10 },
    })

  it("la llamada empezó 13:58 y confirma a las 14:00 · el pedido no entra", async () => {
    congelar(DOMINGO_14_00)
    sembrarLlamada()
    const { handleConfirmOrder } = await import("@/lib/voice/vapi-tools")
    const r = await handleConfirmOrder("llamada-1")
    expect(r.ok).toBe(false)
    expect(r.error).toBe("local_cerrado")
    expect(r.message).toContain(HORARIO)
    expect(supa.filas("orders")).toHaveLength(0)
  })

  it("domingo 13:59 · el pedido entra esperando la ubicación", async () => {
    congelar(DOMINGO_13_59)
    sembrarLlamada()
    const { handleConfirmOrder } = await import("@/lib/voice/vapi-tools")
    const r = await handleConfirmOrder("llamada-1")
    expect(r.error).not.toBe("local_cerrado")
    expect(supa.filas("orders")).toHaveLength(1)
    expect(supa.filas("orders")[0].status).toBe("PENDING_LOCATION")
  })
})

describe("WhatsApp · el cliente manda la ubicación o el detalle", () => {
  const mensaje = async (campos: Record<string, string>) => {
    const { POST } = await import("@/app/api/whatsapp/incoming/route")
    const res = await POST(new Request("http://x/api/whatsapp/incoming", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(campos).toString(),
    }) as never)
    return res.text()
  }
  const sembrarPedido = (status: string) =>
    supa.sembrar("orders", { client_slug: "naufrago", customer_phone: "593991234567", order_code: "NF-1", status, created_at: "2026-12-30T16:00:00Z" })

  it("miércoles · un pedido a medias se cancela y se responde con el horario", async () => {
    congelar(MIERCOLES_12)
    sembrarPedido("PENDING_LOCATION")
    const xml = await mensaje({ From: "whatsapp:+593991234567", Body: "", Latitude: "-2.17", Longitude: "-79.92" })
    expect(xml).toContain("NF-1")
    expect(xml).toContain(HORARIO)
    expect(supa.filas("orders")[0].status).toBe("CANCELLED")
    expect(supa.filas("orders")[0].dropoff_lat).toBeUndefined()
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it("domingo 14:00 · el detalle final no confirma ni despacha", async () => {
    congelar(DOMINGO_14_00)
    sembrarPedido("PENDING_LOCATION_DETAIL")
    const xml = await mensaje({ From: "whatsapp:+593991234567", Body: "timbre azul" })
    expect(xml).toContain(HORARIO)
    expect(supa.filas("orders")[0].status).toBe("CANCELLED")
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it("jueves 8:00 · la ubicación avanza como siempre", async () => {
    congelar(JUEVES_8_00)
    sembrarPedido("PENDING_LOCATION")
    const xml = await mensaje({ From: "whatsapp:+593991234567", Body: "", Latitude: "-2.17", Longitude: "-79.92" })
    expect(xml).toContain("Ubicación recibida")
    expect(supa.filas("orders")[0].status).toBe("PENDING_LOCATION_DETAIL")
  })

  it("sin pedido en curso · la respuesta automática dice el horario", async () => {
    congelar(MIERCOLES_12)
    const xml = await mensaje({ From: "whatsapp:+593991234567", Body: "hola" })
    expect(xml).toContain(`atendemos ${HORARIO}`)
  })
})

describe("despacho de un pedido de WhatsApp/voz", () => {
  const despachar = async () => {
    const { POST } = await import("@/app/api/courier/order-from-confirmed/route")
    return POST(new Request("http://x/api/courier/order-from-confirmed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderCode: "NF-2" }),
    }) as never)
  }

  it("jueves 7:59 · no cotiza ni pide motorizado", async () => {
    congelar(JUEVES_7_59)
    supa.sembrar("orders", { order_code: "NF-2", status: "CONFIRMED", dropoff_lat: -2.17, dropoff_lng: -79.92, cart_lines: [] })
    const res = await despachar()
    const cuerpo = await res.json()
    expect(res.status).toBe(409)
    expect(cuerpo.error).toBe("local_cerrado")
    expect(mockGetDeliveryQuote).not.toHaveBeenCalled()
    expect(mockCreateOrder).not.toHaveBeenCalled()
  })
})
