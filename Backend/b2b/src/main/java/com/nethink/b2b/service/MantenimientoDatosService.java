package com.nethink.b2b.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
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
}
