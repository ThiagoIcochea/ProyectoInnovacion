package com.nethink.b2b.service;

import com.nethink.b2b.entity.Solicitud.EstadoSolicitud;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Indicadores del dashboard de administrador en una sola llamada.
 * Todo se agrega en la base de datos (JPQL) para no cargar entidades completas
 * en el plan gratuito de Render.
 */
@Service
public class AnaliticaAdminService {

    private static final Set<EstadoSolicitud> CERRADAS_OK = EnumSet.of(EstadoSolicitud.ENTREGADA, EstadoSolicitud.COMPLETADA);
    private static final Set<EstadoSolicitud> CERRADAS_KO = EnumSet.of(
            EstadoSolicitud.CANCELADA, EstadoSolicitud.RECHAZADA, EstadoSolicitud.PEDIDO_RECHAZADO,
            EstadoSolicitud.NO_ENTREGADA, EstadoSolicitud.VENCIDA);

    @PersistenceContext
    private EntityManager em;

    @Transactional(readOnly = true)
    public Map<String, Object> resumen(int meses) {
        int rango = Math.max(3, Math.min(meses, 24));
        LocalDateTime desde = YearMonth.now().minusMonths(rango - 1L).atDay(1).atStartOfDay();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("generadoEn", LocalDateTime.now());
        out.put("meses", rango);

        // ── Solicitudes por estado ───────────────────────────────────────
        Map<EstadoSolicitud, long[]> porEstado = new LinkedHashMap<>();
        BigDecimal volumen = BigDecimal.ZERO;
        long totalSolicitudes = 0;
        for (Object[] r : list("SELECT s.estado, COUNT(s), COALESCE(SUM(s.total), 0) FROM Solicitud s GROUP BY s.estado")) {
            EstadoSolicitud e = (EstadoSolicitud) r[0];
            long n = num(r[1]).longValue();
            totalSolicitudes += n;
            porEstado.put(e, new long[]{n});
            if (e != null && !CERRADAS_KO.contains(e)) volumen = volumen.add(dec(r[2]));
        }
        long completadas = sum(porEstado, CERRADAS_OK);
        long fallidas = sum(porEstado, CERRADAS_KO);
        long enCurso = totalSolicitudes - completadas - fallidas;
        long validas = totalSolicitudes - fallidas;

        List<Map<String, Object>> estados = new ArrayList<>();
        porEstado.forEach((e, v) -> estados.add(Map.of(
                "estado", e == null ? "SIN_ESTADO" : e.name(),
                "etiqueta", etiqueta(e),
                "grupo", e == null ? "otro" : CERRADAS_OK.contains(e) ? "completada" : CERRADAS_KO.contains(e) ? "fallida" : "curso",
                "cantidad", v[0])));
        estados.sort((a, b) -> Long.compare((long) b.get("cantidad"), (long) a.get("cantidad")));

        // ── Usuarios y proveedores ───────────────────────────────────────
        Map<String, Long> usuariosPorRol = new LinkedHashMap<>();
        long usuariosActivos = 0, usuariosTotal = 0;
        for (Object[] r : list("SELECT COALESCE(r.nombre, 'SIN_ROL'), u.estado, COUNT(u) FROM Usuario u LEFT JOIN u.rol r GROUP BY r.nombre, u.estado")) {
            String rol = String.valueOf(r[0]).toUpperCase();
            if (rol.contains("ADMIN")) continue;
            long n = num(r[2]).longValue();
            usuariosTotal += n;
            usuariosPorRol.merge(rol, n, Long::sum);
            if (r[1] != null && "ACTIVO".equals(r[1].toString())) usuariosActivos += n;
        }
        long proveedoresTotal = 0, proveedoresActivos = 0;
        for (Object[] r : list("SELECT p.estado, COUNT(p) FROM Proveedor p GROUP BY p.estado")) {
            long n = num(r[1]).longValue();
            proveedoresTotal += n;
            if (r[0] != null && "ACTIVO".equalsIgnoreCase(r[0].toString())) proveedoresActivos += n;
        }

        // ── Serie mensual ────────────────────────────────────────────────
        Map<YearMonth, Map<String, Object>> serie = new LinkedHashMap<>();
        for (int i = rango - 1; i >= 0; i--) {
            YearMonth ym = YearMonth.now().minusMonths(i);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("mes", ym.toString());
            m.put("solicitudes", 0L);
            m.put("completadas", 0L);
            m.put("canceladas", 0L);
            m.put("volumen", BigDecimal.ZERO);
            m.put("nuevosUsuarios", 0L);
            serie.put(ym, m);
        }
        for (Object[] r : em.createQuery("SELECT s.fechaCreacion, s.estado, s.total FROM Solicitud s WHERE s.fechaCreacion >= :d", Object[].class)
                .setParameter("d", desde).getResultList()) {
            if (r[0] == null) continue;
            Map<String, Object> m = serie.get(YearMonth.from((LocalDateTime) r[0]));
            if (m == null) continue;
            EstadoSolicitud e = (EstadoSolicitud) r[1];
            m.put("solicitudes", (long) m.get("solicitudes") + 1);
            if (e != null && CERRADAS_OK.contains(e)) m.put("completadas", (long) m.get("completadas") + 1);
            if (e != null && CERRADAS_KO.contains(e)) m.put("canceladas", (long) m.get("canceladas") + 1);
            else m.put("volumen", ((BigDecimal) m.get("volumen")).add(dec(r[2])));
        }
        for (Object[] r : em.createQuery("SELECT u.fechaRegistro, r.nombre FROM Usuario u LEFT JOIN u.rol r WHERE u.fechaRegistro >= :d", Object[].class)
                .setParameter("d", desde).getResultList()) {
            if (r[0] == null || (r[1] != null && r[1].toString().toUpperCase().contains("ADMIN"))) continue;
            Map<String, Object> m = serie.get(YearMonth.from((LocalDateTime) r[0]));
            if (m != null) m.put("nuevosUsuarios", (long) m.get("nuevosUsuarios") + 1);
        }
        serie.values().forEach(m -> m.put("volumen", ((BigDecimal) m.get("volumen")).setScale(2, RoundingMode.HALF_UP)));

        // ── Top proveedores por volumen ──────────────────────────────────
        List<Map<String, Object>> topProveedores = new ArrayList<>();
        List<Object[]> top = em.createQuery(
                        "SELECT p.idProveedor, p.razonSocial, COUNT(s), COALESCE(SUM(s.total), 0) FROM Solicitud s JOIN s.proveedor p "
                                + "WHERE s.estado NOT IN :ko GROUP BY p.idProveedor, p.razonSocial ORDER BY COALESCE(SUM(s.total), 0) DESC",
                        Object[].class)
                .setParameter("ko", CERRADAS_KO).setMaxResults(6).getResultList();
        Map<Integer, Double> ratingProv = new LinkedHashMap<>();
        for (Object[] r : list("SELECT s.proveedor.idProveedor, AVG((e.estrellasServicio + e.estrellasCalidad + e.estrellasTiempo + e.estrellasComunicacion) / 4.0), COUNT(e) "
                + "FROM Evaluacion e, Solicitud s WHERE e.idSolicitud = s.idSolicitud GROUP BY s.proveedor.idProveedor")) {
            ratingProv.put((Integer) r[0], r[1] == null ? null : num(r[1]).doubleValue());
        }
        for (Object[] r : top) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("idProveedor", r[0]);
            m.put("razonSocial", r[1]);
            m.put("solicitudes", num(r[2]).longValue());
            m.put("volumen", dec(r[3]).setScale(2, RoundingMode.HALF_UP));
            m.put("calificacion", redondear(ratingProv.get((Integer) r[0])));
            topProveedores.add(m);
        }

        // ── Volumen por categoría ────────────────────────────────────────
        List<Map<String, Object>> categorias = new ArrayList<>();
        for (Object[] r : em.createQuery(
                        "SELECT COALESCE(c.nombre, 'Sin categoría'), COALESCE(SUM(d.precioUnitario * d.cantidad), 0), COALESCE(SUM(d.cantidad), 0) "
                                + "FROM DetalleSolicitud d JOIN d.solicitud s JOIN d.proveedorProducto pp JOIN pp.producto pr LEFT JOIN pr.categoria c "
                                + "WHERE s.estado NOT IN :ko GROUP BY c.nombre ORDER BY COALESCE(SUM(d.precioUnitario * d.cantidad), 0) DESC",
                        Object[].class)
                .setParameter("ko", CERRADAS_KO).setMaxResults(8).getResultList()) {
            categorias.add(Map.of(
                    "categoria", String.valueOf(r[0]),
                    "volumen", dec(r[1]).setScale(2, RoundingMode.HALF_UP),
                    "unidades", num(r[2]).longValue()));
        }

        // ── Evaluaciones ─────────────────────────────────────────────────
        Object[] ev = em.createQuery("SELECT COUNT(e), AVG(e.estrellasServicio), AVG(e.estrellasCalidad), AVG(e.estrellasTiempo), AVG(e.estrellasComunicacion) FROM Evaluacion e", Object[].class)
                .getSingleResult();
        long totalEval = num(ev[0]).longValue();
        Map<String, Object> evaluaciones = new LinkedHashMap<>();
        evaluaciones.put("total", totalEval);
        Map<String, Object> dims = new LinkedHashMap<>();
        dims.put("servicio", redondear(ev[1]));
        dims.put("calidad", redondear(ev[2]));
        dims.put("tiempo", redondear(ev[3]));
        dims.put("comunicacion", redondear(ev[4]));
        evaluaciones.put("dimensiones", dims);
        Double global = totalEval == 0 ? null : (num(ev[1]).doubleValue() + num(ev[2]).doubleValue() + num(ev[3]).doubleValue() + num(ev[4]).doubleValue()) / 4.0;
        evaluaciones.put("promedio", redondear(global));
        long[] dist = new long[5];
        for (Object[] r : list("SELECT e.estrellasServicio, e.estrellasCalidad, e.estrellasTiempo, e.estrellasComunicacion FROM Evaluacion e")) {
            double avg = (num(r[0]).doubleValue() + num(r[1]).doubleValue() + num(r[2]).doubleValue() + num(r[3]).doubleValue()) / 4.0;
            int idx = (int) Math.max(1, Math.min(5, Math.round(avg))) - 1;
            dist[idx]++;
        }
        List<Map<String, Object>> distribucion = new ArrayList<>();
        for (int i = 5; i >= 1; i--) distribucion.add(Map.of("estrellas", i, "cantidad", dist[i - 1]));
        evaluaciones.put("distribucion", distribucion);
        evaluaciones.put("tasaEvaluacion", completadas == 0 ? 0 : redondear(Math.min(100.0, totalEval * 100.0 / completadas)));
        List<Map<String, Object>> recientes = new ArrayList<>();
        for (Object[] r : em.createQuery("SELECT e.idSolicitud, p.razonSocial, e.estrellasServicio, e.estrellasCalidad, e.estrellasTiempo, e.estrellasComunicacion, e.comentario, e.fecha "
                        + "FROM Evaluacion e, Solicitud s JOIN s.proveedor p WHERE e.idSolicitud = s.idSolicitud ORDER BY e.fecha DESC", Object[].class)
                .setMaxResults(5).getResultList()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("idSolicitud", r[0]);
            m.put("proveedor", r[1]);
            m.put("promedio", redondear((num(r[2]).doubleValue() + num(r[3]).doubleValue() + num(r[4]).doubleValue() + num(r[5]).doubleValue()) / 4.0));
            m.put("comentario", r[6]);
            m.put("fecha", r[7]);
            recientes.add(m);
        }
        evaluaciones.put("recientes", recientes);

        // ── Reclamos ─────────────────────────────────────────────────────
        Map<String, Long> reclamos = new LinkedHashMap<>();
        long reclamosTotal = 0;
        for (Object[] r : list("SELECT COALESCE(r.estado, 'SIN_ESTADO'), COUNT(r) FROM Reclamo r GROUP BY r.estado")) {
            long n = num(r[1]).longValue();
            reclamosTotal += n;
            reclamos.merge(String.valueOf(r[0]).toUpperCase(), n, Long::sum);
        }
        long reclamosAbiertos = reclamos.entrySet().stream()
                .filter(e -> !e.getKey().contains("RESUELT") && !e.getKey().contains("CERRAD") && !e.getKey().contains("RECHAZ"))
                .mapToLong(Map.Entry::getValue).sum();

        // ── KPIs ─────────────────────────────────────────────────────────
        Map<String, Object> kpis = new LinkedHashMap<>();
        kpis.put("usuariosTotal", usuariosTotal);
        kpis.put("usuariosActivos", usuariosActivos);
        kpis.put("clientes", usuariosPorRol.getOrDefault("CLIENTE", 0L));
        kpis.put("proveedoresTotal", proveedoresTotal);
        kpis.put("proveedoresActivos", proveedoresActivos);
        kpis.put("solicitudesTotal", totalSolicitudes);
        kpis.put("solicitudesEnCurso", enCurso);
        kpis.put("solicitudesCompletadas", completadas);
        kpis.put("solicitudesFallidas", fallidas);
        kpis.put("volumenTotal", volumen.setScale(2, RoundingMode.HALF_UP));
        kpis.put("ticketPromedio", validas == 0 ? BigDecimal.ZERO : volumen.divide(BigDecimal.valueOf(validas), 2, RoundingMode.HALF_UP));
        kpis.put("tasaCumplimiento", (completadas + fallidas) == 0 ? 0 : redondear(completadas * 100.0 / (completadas + fallidas)));
        kpis.put("calificacionPromedio", redondear(global));
        kpis.put("evaluacionesTotal", totalEval);
        kpis.put("reclamosTotal", reclamosTotal);
        kpis.put("reclamosAbiertos", reclamosAbiertos);

        out.put("kpis", kpis);
        out.put("serieMensual", new ArrayList<>(serie.values()));
        out.put("porEstado", estados);
        out.put("topProveedores", topProveedores);
        out.put("categorias", categorias);
        out.put("evaluaciones", evaluaciones);
        out.put("reclamos", reclamos);
        return out;
    }

    // ── Utilidades ──────────────────────────────────────────────────────

    private List<Object[]> list(String jpql) {
        return em.createQuery(jpql, Object[].class).getResultList();
    }

    private static long sum(Map<EstadoSolicitud, long[]> m, Set<EstadoSolicitud> set) {
        return m.entrySet().stream().filter(e -> e.getKey() != null && set.contains(e.getKey())).mapToLong(e -> e.getValue()[0]).sum();
    }

    private static Number num(Object o) {
        return o instanceof Number n ? n : 0;
    }

    private static BigDecimal dec(Object o) {
        if (o instanceof BigDecimal b) return b;
        if (o instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        return BigDecimal.ZERO;
    }

    private static Double redondear(Object o) {
        if (!(o instanceof Number n)) return null;
        return Math.round(n.doubleValue() * 10.0) / 10.0;
    }

    static String etiqueta(EstadoSolicitud e) {
        if (e == null) return "Sin estado";
        return switch (e) {
            case CREADA -> "Creada";
            case COTIZADA -> "Cotizada";
            case ACEPTADA -> "Aceptada";
            case PEDIDO_APROBADO -> "Pedido aprobado";
            case PEDIDO_RECHAZADO -> "Pedido rechazado";
            case RECHAZADA -> "Rechazada";
            case PAGO_PENDIENTE -> "Pago pendiente";
            case PAGO_VALIDANDO -> "Validando pago";
            case PAGADA -> "Pagada";
            case CONFIRMADA -> "Confirmada";
            case ESPERANDO_ENVIO -> "Esperando envío";
            case EN_CAMINO -> "En camino";
            case ENTREGADA -> "Entregada";
            case COMPLETADA -> "Completada";
            case CANCELADA -> "Cancelada";
            case NO_ENTREGADA -> "No entregada";
            case EN_RECLAMO, RECLAMO_ABIERTO -> "En reclamo";
            case VENCIDA -> "Vencida";
            case EN_PREPARACION -> "En preparación";
            default -> e.name().charAt(0) + e.name().substring(1).toLowerCase().replace('_', ' ');
        };
    }
}
