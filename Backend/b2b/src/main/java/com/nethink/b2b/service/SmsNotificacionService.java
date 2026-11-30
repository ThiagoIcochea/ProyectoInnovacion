package com.nethink.b2b.service;

import com.nethink.b2b.entity.Solicitud;
import com.nethink.b2b.entity.Usuario;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Avisos por SMS/WhatsApp mediante los webhooks de MacroDroid (el mismo canal que usan el
 * código MFA y el aviso "en camino"). Cada aviso es un macro distinto en el teléfono emisor,
 * identificado por la última parte de la URL del trigger.
 */
@Service
public class SmsNotificacionService {

    private static final String MACRODROID_BASE = "https://trigger.macrodroid.com/543902b9-9627-4797-833f-8ab08ee4a3ec/";
    private static final String DEFAULT_FRONTEND = "https://proyectoinnovacion-1.onrender.com";

    private final ConfigService configService;
    private final LogsSistemaService logsSistemaService;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    public SmsNotificacionService(ConfigService configService, LogsSistemaService logsSistemaService) {
        this.configService = configService;
        this.logsSistemaService = logsSistemaService;
    }

    /** Enlace de evaluación de una solicitud (el mismo que va en el correo). */
    public String enlaceEvaluacion(Integer idSolicitud) {
        String origin = valor("APP_FRONTEND_ORIGIN", DEFAULT_FRONTEND).replaceAll("/+$", "");
        return origin + "/app/requests/evaluation/" + idSolicitud;
    }

    /**
     * Pide al cliente que califique al proveedor por SMS (o WhatsApp si es el único número).
     * Parámetros del webhook: nombre, numero, enlace, solicitud, proveedor.
     * Nunca lanza excepción: un SMS fallido no debe impedir marcar la entrega.
     */
    @Async
    public void enviarEvaluacion(Solicitud solicitud) {
        if (solicitud == null || solicitud.getUsuario() == null) return;
        Usuario cliente = solicitud.getUsuario();
        String numero = soloDigitos(primero(cliente.getTelefono(), cliente.getWhatsapp()));
        Integer idUsuario = cliente.getIdUsuario();
        if (numero.isBlank()) {
            log(idUsuario, "SMS_EVALUACION_OMITIDO", "El cliente no tiene teléfono registrado (solicitud " + solicitud.getIdSolicitud() + ").");
            return;
        }

        String nombre = primero(((cliente.getNombres() == null ? "" : cliente.getNombres()) + " "
                + (cliente.getApellidos() == null ? "" : cliente.getApellidos())).trim(), cliente.getCorreo());
        String proveedor = solicitud.getProveedor() != null && solicitud.getProveedor().getRazonSocial() != null
                ? solicitud.getProveedor().getRazonSocial() : "tu proveedor";
        String codigo = "RFQ-" + (solicitud.getFechaCreacion() != null ? solicitud.getFechaCreacion().getYear() : java.time.Year.now().getValue())
                + "-" + String.format("%04d", solicitud.getIdSolicitud());
        String trigger = valor("MACRODROID_EVALUACION_TRIGGER", "evaluacion").replaceAll("[^A-Za-z0-9_-]", "");

        String url = MACRODROID_BASE + trigger
                + "?nombre=" + encode(nombre)
                + "&numero=" + encode(numero)
                + "&enlace=" + encodeEnlace(enlaceEvaluacion(solicitud.getIdSolicitud()))
                + "&solicitud=" + encode(codigo)
                + "&proveedor=" + encode(proveedor);
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).GET().build();
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            log(idUsuario, response.statusCode() >= 200 && response.statusCode() < 300 ? "SMS_EVALUACION" : "SMS_EVALUACION_ERROR",
                    "Solicitud " + solicitud.getIdSolicitud() + " · HTTP " + response.statusCode());
        } catch (Exception e) {
            log(idUsuario, "SMS_EVALUACION_ERROR", "Solicitud " + solicitud.getIdSolicitud() + ": " + e.getMessage());
        }
    }

    private void log(Integer idUsuario, String accion, String descripcion) {
        try {
            logsSistemaService.registrarLog(idUsuario, accion, "INTEGRACIONES", descripcion, null);
        } catch (Exception ignored) {
            // El log es informativo; no debe romper el envío.
        }
    }

    private String valor(String clave, String porDefecto) {
        try {
            String v = configService.getValor(clave);
            return v == null || v.isBlank() ? porDefecto : v.trim();
        } catch (Exception e) {
            return porDefecto;
        }
    }

    private static String primero(String... values) {
        for (String v : values) if (v != null && !v.isBlank()) return v.trim();
        return "";
    }

    private static String soloDigitos(String v) {
        return v == null ? "" : v.replaceAll("\\D", "");
    }

    private static String encode(String v) {
        return URLEncoder.encode(v == null ? "" : v, StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** ':' y '/' son válidos en un query string: se dejan legibles para que el macro
     *  pueda copiar el enlace tal cual con un regex, sin decodificarlo. */
    private static String encodeEnlace(String v) {
        return encode(v).replace("%3A", ":").replace("%2F", "/");
    }
}
