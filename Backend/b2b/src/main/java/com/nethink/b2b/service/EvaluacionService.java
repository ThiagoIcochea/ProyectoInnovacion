package com.nethink.b2b.service;

import com.nethink.b2b.dto.request.RegistrarEvaluacionRequest;
import com.nethink.b2b.dto.response.EvaluacionResponse;
import com.nethink.b2b.dto.response.IAComentarioResponse;
import com.nethink.b2b.entity.Evaluacion;
import com.nethink.b2b.entity.Proveedor;
import com.nethink.b2b.entity.Solicitud;
import com.nethink.b2b.entity.Solicitud.EstadoSolicitud;
import com.nethink.b2b.entity.SolicitudHistorial;
import com.nethink.b2b.entity.Usuario;
import com.nethink.b2b.repository.EvaluacionRepository;
import com.nethink.b2b.repository.ProveedorRepository;
import com.nethink.b2b.repository.SolicitudHistorialRepository;
import com.nethink.b2b.repository.SolicitudRepository;
import com.nethink.b2b.repository.UsuarioRepository;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Flujo de evaluacion post-entrega:
 * cliente dueño de la solicitud ENTREGADA/COMPLETADA califica una sola vez (1-5 en 4 dimensiones),
 * el comentario pasa por la moderacion IA, la solicitud queda COMPLETADA con historial,
 * el proveedor recibe un correo y la calificacion alimenta el scoring (EvaluacionRepository.promedioCalidad).
 */
@Service
public class EvaluacionService {

    /** Estados desde los que el cliente puede evaluar. */
    public static final Set<EstadoSolicitud> EVALUABLES = EnumSet.of(EstadoSolicitud.ENTREGADA, EstadoSolicitud.COMPLETADA);

    private final EvaluacionRepository evaluacionRepository;
    private final UsuarioRepository usuarioRepo;
    private final SolicitudRepository solicitudRepo;

    @Autowired(required = false)
    private SolicitudHistorialRepository historialRepo;

    @Autowired(required = false)
    private ProveedorRepository proveedorRepo;

    @Autowired(required = false)
    private ModeracionService moderacionService;

    @Autowired(required = false)
    private EmailService emailService;

    public EvaluacionService(EvaluacionRepository evaluacionRepository, UsuarioRepository usuarioRepo, SolicitudRepository solicitudRepo) {
        this.evaluacionRepository = evaluacionRepository;
        this.usuarioRepo = usuarioRepo;
        this.solicitudRepo = solicitudRepo;
    }

    @Transactional
    public EvaluacionResponse registrarEvaluacion(RegistrarEvaluacionRequest request, String correo) {
        Usuario usuario = usuarioRepo.findByCorreo(correo)
                .orElseThrow(() -> new RuntimeException("Usuario no encontrado."));
        Solicitud sol = solicitudRepo.findById(request.getIdSolicitud())
                .orElseThrow(() -> new RuntimeException("La solicitud no existe."));

        if (sol.getUsuario() == null || !Objects.equals(usuario.getIdUsuario(), sol.getUsuario().getIdUsuario())) {
            throw new RuntimeException("Este pedido pertenece a " + (sol.getUsuario() != null ? enmascarar(sol.getUsuario().getCorreo()) : "otra cuenta")
                    + ". Inicia sesión con ese correo para evaluarlo.");
        }
        if (!EVALUABLES.contains(sol.getEstado())) {
            throw new RuntimeException("La solicitud se podrá evaluar cuando el pedido haya sido entregado.");
        }
        if (evaluacionRepository.existsByIdSolicitud(request.getIdSolicitud())) {
            throw new RuntimeException("Esta solicitud ya fue evaluada.");
        }

        String comentario = request.getComentario() == null ? null : request.getComentario().trim();
        if (comentario != null && comentario.length() > 1000) {
            throw new RuntimeException("El comentario no puede superar los 1000 caracteres.");
        }
        if (comentario != null && !comentario.isEmpty() && moderacionService != null) {
            try {
                IAComentarioResponse mod = moderacionService.moderar(comentario);
                if (mod != null && "BLOQUEADO".equalsIgnoreCase(mod.getEstado())) {
                    throw new IllegalStateException("BLOQUEADO");
                }
            } catch (IllegalStateException bloqueado) {
                throw new RuntimeException("El comentario no cumple las normas de la comunidad. Edítalo e inténtalo de nuevo.");
            } catch (Exception iaNoDisponible) {
                // Si la IA no responde, la evaluacion no se bloquea.
            }
        }

        Evaluacion evaluacion = new Evaluacion();
        evaluacion.setIdSolicitud(request.getIdSolicitud());
        evaluacion.setEstrellasServicio(request.getEstrellasServicio());
        evaluacion.setEstrellasCalidad(request.getEstrellasCalidad());
        evaluacion.setEstrellasTiempo(request.getEstrellasTiempo());
        evaluacion.setEstrellasComunicacion(request.getEstrellasComunicacion());
        evaluacion.setComentario(comentario == null || comentario.isEmpty() ? null : comentario);
        evaluacion.setFecha(LocalDateTime.now());
        Evaluacion guardada = evaluacionRepository.save(evaluacion);

        if (sol.getEstado() != EstadoSolicitud.COMPLETADA) {
            sol.setEstado(EstadoSolicitud.COMPLETADA);
            solicitudRepo.save(sol);
        }
        if (historialRepo != null) {
            SolicitudHistorial h = new SolicitudHistorial();
            h.setSolicitud(sol);
            h.setIdUsuario(usuario.getIdUsuario());
            h.setEstado(EstadoSolicitud.COMPLETADA.name());
            h.setDescripcion("Evaluación registrada: " + String.format("%.1f", promedio(guardada)) + " de 5 estrellas");
            h.setFecha(LocalDateTime.now());
            historialRepo.save(h);
        }
        notificarProveedor(sol, guardada);
        return toResponse(guardada);
    }

    /** Estado de evaluacion de una solicitud para el cliente dueño (o admin). */
    @Transactional(readOnly = true)
    public Map<String, Object> resumenSolicitud(Integer idSolicitud, String correo) {
        Usuario usuario = usuarioRepo.findByCorreo(correo)
                .orElseThrow(() -> new RuntimeException("Usuario no encontrado."));
        Solicitud sol = solicitudRepo.findById(idSolicitud)
                .orElseThrow(() -> new RuntimeException("La solicitud no existe."));
        boolean esDueno = sol.getUsuario() != null && Objects.equals(usuario.getIdUsuario(), sol.getUsuario().getIdUsuario());
        boolean esAdmin = usuario.getRol() != null && usuario.getRol().getNombre() != null
                && usuario.getRol().getNombre().toUpperCase().contains("ADMIN");
        boolean esProveedor = sol.getProveedor() != null && sol.getProveedor().getUsuario() != null
                && Objects.equals(sol.getProveedor().getUsuario().getIdUsuario(), usuario.getIdUsuario());
        if (!esDueno && !esAdmin && !esProveedor) {
            // Se abrió el enlace con otra cuenta: no se revela nada del pedido, solo a qué
            // correo (enmascarado) llegó, para que la persona inicie sesión con esa cuenta.
            Map<String, Object> ajena = new LinkedHashMap<>();
            ajena.put("idSolicitud", sol.getIdSolicitud());
            ajena.put("cuentaDistinta", true);
            ajena.put("correoPedido", sol.getUsuario() != null ? enmascarar(sol.getUsuario().getCorreo()) : null);
            ajena.put("puedeEvaluar", false);
            return ajena;
        }

        Evaluacion ev = evaluacionRepository.findByIdSolicitud(idSolicitud).orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("idSolicitud", sol.getIdSolicitud());
        out.put("codigo", "RFQ-" + (sol.getFechaCreacion() != null ? sol.getFechaCreacion().getYear() : java.time.Year.now().getValue()) + "-" + String.format("%04d", sol.getIdSolicitud()));
        out.put("cuentaDistinta", false);
        out.put("proveedor", sol.getProveedor() != null ? sol.getProveedor().getRazonSocial() : null);
        out.put("total", sol.getTotal());
        out.put("estado", sol.getEstado() != null ? sol.getEstado().name() : null);
        out.put("fechaEntrega", sol.getFechaEntrega() != null ? sol.getFechaEntrega() : sol.getFechaConfirmacion());
        out.put("evaluada", ev != null);
        out.put("puedeEvaluar", esDueno && ev == null && EVALUABLES.contains(sol.getEstado()));
        out.put("evaluacion", ev == null ? null : toResponse(ev));
        return out;
    }

    /** Ids de solicitudes ya evaluadas por el cliente autenticado, con su promedio. */
    @Transactional(readOnly = true)
    public Map<Integer, Double> evaluadasPorCliente(String correo) {
        Usuario usuario = usuarioRepo.findByCorreo(correo)
                .orElseThrow(() -> new RuntimeException("Usuario no encontrado."));
        Map<Integer, Double> out = new LinkedHashMap<>();
        for (Evaluacion e : evaluacionRepository.findByCliente(usuario.getIdUsuario())) {
            out.put(e.getIdSolicitud(), redondear(promedio(e)));
        }
        return out;
    }

    /** Evaluaciones recibidas por el proveedor autenticado, con promedios por dimension. */
    @Transactional(readOnly = true)
    public Map<String, Object> recibidasPorProveedor(String correo) {
        if (proveedorRepo == null) throw new RuntimeException("Servicio no disponible.");
        Proveedor proveedor = proveedorRepo.findByUsuario_Correo(correo)
                .orElseThrow(() -> new RuntimeException("Solo los proveedores pueden ver sus evaluaciones."));
        List<Evaluacion> lista = evaluacionRepository.findByProveedor(proveedor.getIdProveedor());

        double s = 0, c = 0, t = 0, m = 0;
        long[] dist = new long[5];
        List<Map<String, Object>> items = new ArrayList<>();
        for (Evaluacion e : lista) {
            s += nz(e.getEstrellasServicio());
            c += nz(e.getEstrellasCalidad());
            t += nz(e.getEstrellasTiempo());
            m += nz(e.getEstrellasComunicacion());
            int idx = (int) Math.max(1, Math.min(5, Math.round(promedio(e)))) - 1;
            dist[idx]++;
            Map<String, Object> it = new LinkedHashMap<>(toMap(toResponse(e)));
            it.put("codigo", "RFQ-2026-" + String.format("%04d", e.getIdSolicitud()));
            it.put("promedio", redondear(promedio(e)));
            items.add(it);
        }
        int n = lista.size();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", n);
        out.put("promedio", n == 0 ? null : redondear((s + c + t + m) / (4.0 * n)));
        Map<String, Object> dims = new LinkedHashMap<>();
        dims.put("servicio", n == 0 ? null : redondear(s / n));
        dims.put("calidad", n == 0 ? null : redondear(c / n));
        dims.put("tiempo", n == 0 ? null : redondear(t / n));
        dims.put("comunicacion", n == 0 ? null : redondear(m / n));
        out.put("dimensiones", dims);
        List<Map<String, Object>> distribucion = new ArrayList<>();
        for (int i = 5; i >= 1; i--) distribucion.add(Map.of("estrellas", i, "cantidad", dist[i - 1]));
        out.put("distribucion", distribucion);
        out.put("evaluaciones", items);
        return out;
    }

    // ── Internos ────────────────────────────────────────────────────────

    private void notificarProveedor(Solicitud sol, Evaluacion ev) {
        if (emailService == null || sol.getProveedor() == null || sol.getProveedor().getUsuario() == null) return;
        try {
            emailService.enviarCorreoActualizacionUsuario(
                    sol.getProveedor().getUsuario(),
                    "Recibiste una nueva evaluación",
                    "La solicitud RFQ-2026-" + String.format("%04d", sol.getIdSolicitud()) + " fue calificada con "
                            + String.format("%.1f", promedio(ev)) + " de 5 estrellas."
                            + (ev.getComentario() != null ? " Comentario del cliente: \"" + escapar(ev.getComentario()) + "\"" : ""),
                    "Nueva evaluación - NETHINK B2B");
        } catch (Exception ignored) {
            // El correo es informativo; no debe romper el registro.
        }
    }

    private static String escapar(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private static double promedio(Evaluacion e) {
        return (nz(e.getEstrellasServicio()) + nz(e.getEstrellasCalidad()) + nz(e.getEstrellasTiempo()) + nz(e.getEstrellasComunicacion())) / 4.0;
    }

    private static int nz(Integer v) {
        return v == null ? 0 : v;
    }

    private static double redondear(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static Map<String, Object> toMap(EvaluacionResponse r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("idEvaluacion", r.getIdEvaluacion());
        m.put("idSolicitud", r.getIdSolicitud());
        m.put("estrellasServicio", r.getEstrellasServicio());
        m.put("estrellasCalidad", r.getEstrellasCalidad());
        m.put("estrellasTiempo", r.getEstrellasTiempo());
        m.put("estrellasComunicacion", r.getEstrellasComunicacion());
        m.put("comentario", r.getComentario());
        m.put("fecha", r.getFecha());
        return m;
    }

    private static EvaluacionResponse toResponse(Evaluacion e) {
        EvaluacionResponse response = new EvaluacionResponse();
        response.setIdEvaluacion(e.getIdEvaluacion());
        response.setIdSolicitud(e.getIdSolicitud());
        response.setEstrellasServicio(e.getEstrellasServicio());
        response.setEstrellasCalidad(e.getEstrellasCalidad());
        response.setEstrellasTiempo(e.getEstrellasTiempo());
        response.setEstrellasComunicacion(e.getEstrellasComunicacion());
        response.setComentario(e.getComentario());
        response.setFecha(e.getFecha());
        return response;
    }

    /** th***@gmail.com — suficiente para reconocer la cuenta sin exponer el correo completo. */
    static String enmascarar(String correo) {
        if (correo == null || !correo.contains("@")) return "otra cuenta";
        String[] partes = correo.split("@", 2);
        String local = partes[0];
        String visible = local.length() <= 2 ? local.substring(0, 1) : local.substring(0, 2);
        return visible + "***@" + partes[1];
    }
}
