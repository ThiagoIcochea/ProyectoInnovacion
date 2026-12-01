package com.nethink.b2b.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Correcciones de datos idempotentes al iniciar.
 * Las ofertas importadas por la API de proveedores quedaban con estado NULL y no
 * aparecían en el RFQ (p. ej. INTELCOM PERÚ S.A.C.).
 */
@Service
public class MantenimientoDatosService {

    @PersistenceContext
    private EntityManager em;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void corregirEstadosNulos() {
        try {
            int n = em.createNativeQuery(
                    "UPDATE proveedor_producto SET estado = 'ACTIVO' WHERE estado IS NULL OR TRIM(estado) = ''")
                    .executeUpdate();
            if (n > 0) {
                System.out.println("[MANTENIMIENTO] proveedor_producto con estado vacío marcados ACTIVO: " + n);
            }
        } catch (Exception e) {
            System.out.println("[MANTENIMIENTO] No se pudo normalizar proveedor_producto.estado: " + e.getMessage());
        }
    }

    /**
     * Autorizado por el usuario (2026-12-01). "Esperando envío" no existe en el flujo del
     * proveedor de la web; la app móvil lo permitió por error. Esas solicitudes vuelven a
     * En preparación y se quita del historial ese paso (solo los registrados desde 2026-11-30).
     */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void revertirEsperandoEnvio() {
        try {
            int hist = em.createNativeQuery(
                    "DELETE FROM solicitud_historial WHERE estado = 'ESPERANDO_ENVIO' AND fecha >= '2026-11-30 00:00:00'")
                    .executeUpdate();
            int sol = em.createNativeQuery(
                    "UPDATE solicitudes SET estado = 'EN_PREPARACION' WHERE estado = 'ESPERANDO_ENVIO'")
                    .executeUpdate();
            System.out.println("[MANTENIMIENTO] Esperando envío revertido: solicitudes=" + sol + ", historial eliminado=" + hist);
        } catch (Exception e) {
            System.out.println("[MANTENIMIENTO] No se pudo revertir Esperando envío: " + e.getMessage());
        }
    }

    /**
     * Limpieza única autorizada por el usuario (2026-12-01): logs del sistema y de API
     * anteriores a ese momento. Con fecha fija, los reinicios posteriores no borran nada nuevo.
     */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void purgaInicialLogs() {
        purgar("2026-12-01 07:10:00", "[MANTENIMIENTO] Purga inicial");
    }

    /** Retención: cada hora se eliminan logs con más de 7 días para que no se acumulen. */
    @Scheduled(initialDelay = 600000, fixedRate = 3600000)
    @Transactional
    public void retencionLogs() {
        String limite = java.time.LocalDateTime.now().minusDays(7)
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        purgar(limite, "[MANTENIMIENTO] Retención 7 días");
    }

    private void purgar(String antesDe, String etiqueta) {
        try {
            int sis = em.createNativeQuery("DELETE FROM logs_sistema WHERE fecha < :f").setParameter("f", antesDe).executeUpdate();
            int api = em.createNativeQuery("DELETE FROM logs_api WHERE fecha < :f").setParameter("f", antesDe).executeUpdate();
            System.out.println(etiqueta + ": logs_sistema=" + sis + ", logs_api=" + api);
        } catch (Exception e) {
            System.out.println(etiqueta + " falló: " + e.getMessage());
        }
    }
}
