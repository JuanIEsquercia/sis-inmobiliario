// Fuente única de verdad para la navegación del backoffice: nombres,
// permisos y subsecciones. La usan el menú lateral, la barra de accesos
// del celular, las pestañas de cada sección (SeccionTabs), los "Volver"
// (lib/navegacion.ts) y el buscador global (Ctrl+K). Antes cada uno
// tenía su copia y se habían desfasado: la barra del celular decía
// "Alquileres" e "Inicio", y pedía un permiso de Visitas que no existe,
// así que ese acceso no le aparecía a nadie. Un cambio acá se refleja en
// todos lados.
export interface NavChild {
  href: string;
  label: string;
  permission?: string;
}

export interface NavSection {
  href: string;
  label: string;
  permission: string | null;
  /** Nombre para la barra del celular, donde no entra uno largo. */
  labelCorto?: string;
  children?: NavChild[];
}

export const NAV_SECTIONS: NavSection[] = [
  { href: "/backoffice", label: "Panel", permission: "panel.ver" },
  { href: "/backoffice/pedidos", label: "Pedidos", permission: "pedidos.ver" },
  { href: "/backoffice/propiedades", label: "Propiedades", permission: "propiedades.ver" },
  {
    href: "/backoffice/visitas",
    label: "Visitas y llaves",
    labelCorto: "Visitas",
    permission: "visitas.pedir",
    children: [
      { href: "/backoffice/visitas", label: "Tarjetas de visita" },
      { href: "/backoffice/visitas/llaves", label: "Llaves del día", permission: "visitas.gestionar_llaves" },
      { href: "/backoffice/visitas/categorias", label: "Categorías de resultado", permission: "visitas.categorias" },
    ],
  },
  {
    href: "/backoffice/administraciones",
    label: "Administraciones",
    permission: "administraciones.ver",
    children: [
      { href: "/backoffice/administraciones", label: "Contratos" },
      { href: "/backoffice/administraciones/liquidaciones", label: "Liquidaciones" },
      { href: "/backoffice/administraciones/actualizaciones", label: "Actualizaciones" },
      { href: "/backoffice/administraciones/morosidad", label: "Morosidad" },
      { href: "/backoffice/administraciones/rendiciones", label: "Rendiciones" },
    ],
  },
  {
    href: "/backoffice/caja",
    label: "Caja",
    permission: "caja.ver",
    children: [
      { href: "/backoffice/caja", label: "Movimientos" },
      { href: "/backoffice/caja/ventas", label: "Ventas" },
      { href: "/backoffice/caja/tasaciones", label: "Tasaciones" },
      { href: "/backoffice/caja/comisiones", label: "Comisión de alquileres" },
      { href: "/backoffice/caja/administracion", label: "Comisión de administración" },
      { href: "/backoffice/caja/egresos", label: "Egresos", permission: "caja.egresos.ver" },
      { href: "/backoffice/caja/consolidado", label: "Consolidado", permission: "caja.consolidado.ver" },
      { href: "/backoffice/caja/proyeccion", label: "Proyección", permission: "caja.proyeccion.ver" },
    ],
  },
  { href: "/backoffice/historial", label: "Historial", permission: "historial.ver" },
  { href: "/backoffice/clientes", label: "Clientes", permission: "clientes.ver" },
  {
    href: "/backoffice/central-deudores",
    label: "Central de Deudores",
    permission: "central_deudores.consultar",
  },
  {
    href: "/backoffice/presupuestos",
    label: "Presupuestador",
    permission: "presupuestos.ver",
    children: [
      { href: "/backoffice/presupuestos", label: "Presupuestos" },
      { href: "/backoffice/presupuestos/conceptos", label: "Conceptos", permission: "presupuestos.conceptos.gestionar" },
    ],
  },
  {
    href: "/backoffice/agentes",
    label: "Pagos a agentes",
    permission: null,
    children: [
      { href: "/backoffice/agentes", label: "Saldos" },
      { href: "/backoffice/agentes/esquema", label: "Esquema de comisiones", permission: "comisiones.ver" },
    ],
  },
  {
    href: "/backoffice/usuarios",
    label: "Usuarios",
    permission: "usuarios.ver",
    children: [
      { href: "/backoffice/usuarios", label: "Usuarios" },
      { href: "/backoffice/usuarios/grupos", label: "Grupos de contratos", permission: "administraciones.grupos.gestionar" },
    ],
  },
  {
    href: "/backoffice/metricas",
    label: "Métricas",
    permission: "metricas.ver",
    children: [
      { href: "/backoffice/metricas", label: "Sitio" },
      { href: "/backoffice/metricas/equipo", label: "Equipo", permission: "metricas.equipo.ver" },
    ],
  },
  { href: "/backoffice/sitio", label: "Sitio público", permission: "sitio.gestionar" },
];

// Primera sección a la que este usuario SÍ puede entrar, salteando el
// Panel. Existe porque /backoffice es la pantalla de aterrizaje de todo
// el backoffice: la empuja el login y también el proxy, y además es a
// donde redirige requirePermission cuando falta un permiso. Desde que el
// Panel pide `panel.ver`, alguien sin ese permiso que caiga ahí tiene que
// poder seguir a algún lado, o queda rebotando.
//
// Devuelve `null` si no hay ninguna sección disponible — en ese caso NO
// hay que redirigir a ningún lado (sería el rebote), sino mostrar un
// cartel de "sin acceso" y cortar.
export function firstAvailableSection(permissions: string[]): string | null {
  const section = NAV_SECTIONS.find(
    (s) => s.href !== "/backoffice" && (s.permission === null || permissions.includes(s.permission))
  );
  return section?.href ?? null;
}
