/**
 * horario.test.ts · R162 · actualizado 27-dic
 *
 * El horario de Emilio (27-dic 16:04 Zúrich): jueves a domingo, 8:00 a 14:00;
 * cerrado lunes, martes y miércoles. Y lo que importa: que el cierre se decida
 * con la hora DE LA COCINA, no con el reloj de quien mira la página desde otro país.
 */
import { describe, it, expect, vi, afterEach } from "vitest"
import {
  COCINA_ABRE_H,
  COCINA_CIERRA_H,
  DIAS_CERRADOS,
  HORARIO_TEXTO,
  cocinaAbierta,
  cocinaAbiertaCon,
  INAUGURACION,
  DIAS_EXTRA_ABIERTOS,
  antesDeLaInauguracion,
  avisoDeLaInauguracion,
  fechaEnLaCocina,
  mensajeDeCerrado,
} from "@/lib/horario"

/** Un instante real en UTC · Ecuador es UTC-5 todo el año. */
const enGuayaquil = (dia: string, hora: number, minuto = 0) =>
  new Date(`${dia}T${String(hora + 5).padStart(2, "0")}:${String(minuto).padStart(2, "0")}:00Z`)

afterEach(() => vi.useRealTimers())

const congelar = (d: Date) => { vi.useFakeTimers(); vi.setSystemTime(d) }

// 2026-12-27 domingo · 28 lunes · 29 martes · 30 miércoles · 31 jueves · 2027-01-01 viernes · 02 sábado
describe("el horario que puso Emilio · 27-dic", () => {
  it("abre a las 8 y cierra a las 14", () => {
    expect(COCINA_ABRE_H).toBe(8)
    expect(COCINA_CIERRA_H).toBe(14)
  })

  it("cierra lunes, martes y miércoles", () => {
    expect([...DIAS_CERRADOS]).toEqual([1, 2, 3])
  })

  it("el texto que lee el cliente dice lo mismo", () => {
    expect(HORARIO_TEXTO).toBe("jueves a domingo de 8:00 a 14:00")
  })
})

describe("¿está abierta la cocina? · el horario de cada semana", () => {
  it("jueves a las 7:59 · todavía cerrado", () => {
    congelar(enGuayaquil("2026-12-31", 7, 59))
    expect(cocinaAbiertaCon("", [])).toBe(false)
  })

  it("jueves a las 8:00 en punto · abre", () => {
    congelar(enGuayaquil("2026-12-31", 8, 0))
    expect(cocinaAbiertaCon("", [])).toBe(true)
  })

  it("a las 13:59 todavía se puede pedir", () => {
    congelar(enGuayaquil("2026-12-31", 13, 59))
    expect(cocinaAbiertaCon("", [])).toBe(true)
  })

  it("a las 14:00 en punto ya no", () => {
    congelar(enGuayaquil("2026-12-31", 14, 0))
    expect(cocinaAbiertaCon("", [])).toBe(false)
  })

  it("viernes, sábado y domingo al mediodía · abierto", () => {
    for (const dia of ["2027-01-01", "2027-01-02", "2026-12-27"]) {
      congelar(enGuayaquil(dia, 12))
      expect(cocinaAbiertaCon("", [])).toBe(true)
    }
  })

  it("domingo a las 14:00 · cerrado", () => {
    congelar(enGuayaquil("2026-12-27", 14, 0))
    expect(cocinaAbiertaCon("", [])).toBe(false)
  })

  it("lunes, martes y miércoles al mediodía · cerrado", () => {
    for (const dia of ["2026-12-28", "2026-12-29", "2026-12-30"]) {
      congelar(enGuayaquil(dia, 12))
      expect(cocinaAbiertaCon("", [])).toBe(false)
    }
  })

  it("manda la hora de la COCINA, no la de quien mira", () => {
    // 2027-01-01 03:00 UTC = jueves 31-dic 22:00 en Guayaquil · cerrado acá,
    // aunque en el reloj UTC ya sea viernes de madrugada.
    congelar(new Date("2027-01-01T03:00:00Z"))
    expect(cocinaAbiertaCon("", [])).toBe(false)
    // 2027-01-04 13:30 UTC = lunes 4-ene 8:30 en Guayaquil · lunes cerrado.
    congelar(new Date("2027-01-04T13:30:00Z"))
    expect(cocinaAbiertaCon("", [])).toBe(false)
  })
})

describe("pedidos abiertos · 27-dic (Emilio 16:04 Zúrich)", () => {
  it("ya no hay cierre de inauguración ni días extra", () => {
    expect(INAUGURACION).toBe("")
    expect([...DIAS_EXTRA_ABIERTOS]).toEqual([])
  })

  it("con la constante real: abre en horario y cierra fuera", () => {
    congelar(enGuayaquil("2026-12-31", 10))
    expect(antesDeLaInauguracion()).toBe(false)
    expect(cocinaAbierta()).toBe(true)
    congelar(enGuayaquil("2026-12-30", 10))
    expect(cocinaAbierta()).toBe(false)
  })

  it("el mensaje de cerrado dice el horario nuevo, sin el viejo ni el aviso de inauguración", () => {
    const m = mensajeDeCerrado(enGuayaquil("2026-12-28", 10).getTime())
    expect(m).toBe("Estamos cerrados · atendemos jueves a domingo de 8:00 a 14:00. ¡Te esperamos!")
    expect(m).not.toMatch(/lunes de|7:00|15:00|Muy pronto/)
  })
})

describe("si algún día vuelve una fecha de apertura · la misma constante con una fecha", () => {
  const FECHA = "2026-11-25T13:00:00Z" // ejemplo: miércoles 25-nov · 8:00 en Guayaquil
  const MIERCOLES = ["2026-11-25"]

  it("antes de la hora, cerrado aunque sea día y hora de atención (domingo 22-nov a las 10)", () => {
    congelar(enGuayaquil("2026-11-22", 10))
    expect(antesDeLaInauguracion(Date.now(), FECHA)).toBe(true)
    expect(cocinaAbiertaCon(FECHA, MIERCOLES)).toBe(false)
  })

  it("a las 7:59 todavía no; a las 8:00 en punto abre solo", () => {
    congelar(enGuayaquil("2026-11-25", 7, 59))
    expect(cocinaAbiertaCon(FECHA, MIERCOLES)).toBe(false)
    congelar(enGuayaquil("2026-11-25", 8, 0))
    expect(antesDeLaInauguracion(Date.now(), FECHA)).toBe(false)
    expect(cocinaAbiertaCon(FECHA, MIERCOLES)).toBe(true)
  })

  it("un día extra abre solo esa fecha: el miércoles siguiente vuelve a cerrar", () => {
    congelar(enGuayaquil("2026-12-02", 12))
    expect(cocinaAbiertaCon(FECHA, MIERCOLES)).toBe(false)
  })

  it("la fecha es la de la cocina: martes 24 a las 22:00 en Guayaquil ya es 25 en UTC, y sigue cerrado", () => {
    congelar(new Date("2026-11-25T03:00:00Z"))
    expect(fechaEnLaCocina()).toBe("2026-11-24")
    expect(cocinaAbiertaCon(FECHA, MIERCOLES)).toBe(false)
  })

  it("el aviso y el mensaje salen de la fecha", () => {
    expect(avisoDeLaInauguracion(FECHA)).toBe("Inauguramos el miércoles 25 de noviembre · pedidos desde las 8:00")
    expect(mensajeDeCerrado(Date.parse("2026-11-24T17:00:00Z"), FECHA)).toBe(
      "Inauguramos el miércoles 25 de noviembre · pedidos desde las 8:00. ¡Te esperamos!",
    )
    expect(mensajeDeCerrado(Date.parse("2026-12-01T17:00:00Z"), FECHA)).toBe(
      "Estamos cerrados · atendemos jueves a domingo de 8:00 a 14:00. ¡Te esperamos!",
    )
  })

  it("sin fecha (null) no se puede pedir y el aviso no tiene números", () => {
    congelar(enGuayaquil("2026-12-31", 10))
    expect(antesDeLaInauguracion(Date.now(), null)).toBe(true)
    expect(cocinaAbiertaCon(null, [])).toBe(false)
    expect(avisoDeLaInauguracion(null)).toBe("Muy pronto abrimos en Guayaquil · te esperamos")
  })
})
