package com.nethink.b2b.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.Arrays;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** TEMPORAL: diagnóstico de por qué un proveedor no aparece en el RFQ. Se elimina tras revisar los logs. */
@Service
public class DiagnosticoTemporalService {

    @PersistenceContext
    private EntityManager em;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional(readOnly = true)
    public void diagnosticar() {
        try {
            for (Object[] r : em.createQuery(
                    "SELECT p.idProveedor, p.razonSocial, p.estado, u.correo, u.estado, "
                            + "(SELECT COUNT(pp) FROM ProveedorProducto pp WHERE pp.proveedor = p), "
                            + "(SELECT COUNT(pp) FROM ProveedorProducto pp WHERE pp.proveedor = p AND pp.estado = 'ACTIVO' AND pp.stock > 0) "
                            + "FROM Proveedor p LEFT JOIN p.usuario u ORDER BY p.idProveedor", Object[].class).getResultList()) {
                System.out.println("[DIAG] PROV " + Arrays.toString(r));
            }
            for (Object[] r : em.createQuery(
                    "SELECT p.idProveedor, pr.idProducto, pr.nombre, pr.estado, pp.estado, pp.stock, pp.precio, "
                            + "(SELECT COALESCE(SUM(ir.cantidad),0) FROM InventarioReserva ir WHERE ir.proveedorProducto = pp AND ir.estado = 'RESERVADO') "
                            + "FROM ProveedorProducto pp JOIN pp.proveedor p JOIN p.usuario u JOIN pp.producto pr "
                            + "WHERE LOWER(u.correo) = 'ticochearodriguez@gmail.com'", Object[].class).getResultList()) {
                System.out.println("[DIAG] PP " + Arrays.toString(r));
            }
            for (Object[] r : em.createQuery(
                    "SELECT ir.estado, COUNT(ir) FROM InventarioReserva ir GROUP BY ir.estado", Object[].class).getResultList()) {
                System.out.println("[DIAG] RESERVAS " + Arrays.toString(r));
            }
            for (Object[] r : em.createQuery(
                    "SELECT pr.idProducto, pr.nombre, COUNT(DISTINCT pp.proveedor.idProveedor) FROM ProveedorProducto pp JOIN pp.producto pr "
                            + "GROUP BY pr.idProducto, pr.nombre HAVING COUNT(DISTINCT pp.proveedor.idProveedor) >= 2 ORDER BY pr.idProducto", Object[].class)
                    .setMaxResults(40).getResultList()) {
                System.out.println("[DIAG] PRODUCTO_MULTI " + Arrays.toString(r));
            }
        } catch (Exception e) {
            System.out.println("[DIAG] error " + e.getMessage());
        }
    }
}
