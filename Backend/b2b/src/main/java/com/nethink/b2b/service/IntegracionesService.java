package com.nethink.b2b.service;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.nethink.b2b.entity.Configuracion;
import com.nethink.b2b.repository.ConfiguracionRepository;
import com.resend.Resend;
import com.resend.services.emails.model.CreateEmailOptions;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/**
 * Credenciales de correo (Resend) y archivos (Cloudinary).
 *
 * Orden de resolucion: valor ACTIVO en configuracion_sistema y, si no existe,
 * la variable de entorno del servicio (Render). Asi el administrador puede
 * rotar las claves desde el panel sin redeploy, y el entorno queda como respaldo.
 */
@Service
public class IntegracionesService {

    public static final String RESEND_API_KEY = "RESEND_API_KEY";
    public static final String RESEND_FROM = "RESEND_FROM";
    public static final String CLOUDINARY_CLOUD_NAME = "CLOUDINARY_CLOUD_NAME";
    public static final String CLOUDINARY_API_KEY = "CLOUDINARY_API_KEY";
    public static final String CLOUDINARY_API_SECRET = "CLOUDINARY_API_SECRET";

    public static final String REMITENTE_POR_DEFECTO = "NETHINK B2B <notificaciones@freecodingvibes.shop>";

    /** Claves administradas por este panel; se ocultan del listado generico de configuraciones. */
    public static final Set<String> CLAVES = Set.of(
            RESEND_API_KEY, RESEND_FROM, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
    );

    private record Definicion(String clave, String grupo, String etiqueta, boolean secreto, String propiedadEntorno) {}

    private static final List<Definicion> DEFINICIONES = List.of(
            new Definicion(RESEND_API_KEY, "EMAIL", "API key de Resend", true, "RESEND_API_KEY"),
            new Definicion(RESEND_FROM, "EMAIL", "Remitente", false, "RESEND_FROM"),
            new Definicion(CLOUDINARY_CLOUD_NAME, "CLOUDINARY", "Cloud name", false, "cloudinary.cloud-name"),
            new Definicion(CLOUDINARY_API_KEY, "CLOUDINARY", "API key", true, "cloudinary.api-key"),
            new Definicion(CLOUDINARY_API_SECRET, "CLOUDINARY", "API secret", true, "cloudinary.api-secret")
    );

    private final ConfiguracionRepository repo;
    private final Environment env;
    private final Cloudinary cloudinary;

    public IntegracionesService(ConfiguracionRepository repo, Environment env, Cloudinary cloudinary) {
        this.repo = repo;
        this.env = env;
        this.cloudinary = cloudinary;
    }

    // ── Resolucion ─────────────────────────────────────────────────────────

    public String valor(String clave) {
        return valorBd(clave).orElseGet(() -> valorEntorno(clave));
    }

    public Resend resend() {
        String apiKey = valor(RESEND_API_KEY);
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("No hay API key de Resend configurada.");
        }
        return new Resend(apiKey.trim());
    }

    public String remitente() {
        String from = valor(RESEND_FROM);
        return from == null || from.isBlank() ? REMITENTE_POR_DEFECTO : from.trim();
    }

    /** Copia las credenciales vigentes en el bean Cloudinary que usan los servicios de carga. */
    @EventListener(ApplicationReadyEvent.class)
    public synchronized void sincronizarCloudinary() {
        cloudinary.config.cloudName = vacioANull(valor(CLOUDINARY_CLOUD_NAME));
        cloudinary.config.apiKey = vacioANull(valor(CLOUDINARY_API_KEY));
        cloudinary.config.apiSecret = vacioANull(valor(CLOUDINARY_API_SECRET));
    }

    @EventListener
    public void onConfiguracionActualizada(ConfiguracionActualizadaEvent event) {
        if (event.clave() == null || event.clave().toUpperCase(Locale.ROOT).startsWith("CLOUDINARY")) {
            sincronizarCloudinary();
        }
    }

    // ── Panel de administracion ────────────────────────────────────────────

    public Map<String, Object> estado() {
        Map<String, Object> grupos = new LinkedHashMap<>();
        for (String grupo : List.of("EMAIL", "CLOUDINARY")) {
            List<Map<String, Object>> campos = new ArrayList<>();
            boolean completo = true;
            for (Definicion d : DEFINICIONES) {
                if (!d.grupo().equals(grupo)) continue;
                Optional<String> bd = valorBd(d.clave());
                String entorno = valorEntorno(d.clave());
                String efectivo = bd.orElse(entorno);
                String origen = bd.isPresent() ? "BD" : (entorno != null && !entorno.isBlank() ? "ENTORNO" : "SIN_CONFIGURAR");
                boolean opcional = d.clave().equals(RESEND_FROM);
                if (!opcional && "SIN_CONFIGURAR".equals(origen)) completo = false;

                Map<String, Object> campo = new LinkedHashMap<>();
                campo.put("clave", d.clave());
                campo.put("etiqueta", d.etiqueta());
                campo.put("secreto", d.secreto());
                campo.put("opcional", opcional);
                campo.put("origen", origen);
                campo.put("valor", efectivo == null ? "" : (d.secreto() ? enmascarar(efectivo) : efectivo));
                campos.add(campo);
            }
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("configurado", completo);
            g.put("campos", campos);
            if (grupo.equals("EMAIL")) g.put("remitentePorDefecto", REMITENTE_POR_DEFECTO);
            grupos.put(grupo.toLowerCase(Locale.ROOT), g);
        }
        return grupos;
    }

    /**
     * Valida las credenciales nuevas contra el proveedor antes de guardarlas.
     * Esto evita dejar el sistema sin correo: los codigos MFA del propio panel
     * se envian con esta misma API key.
     */
    public String actualizarCorreo(Map<String, String> body, String correoAdmin) {
        String apiKey = nuevoValor(body, RESEND_API_KEY);
        String from = nuevoValor(body, RESEND_FROM);
        if (apiKey == null && from == null) {
            throw new IllegalArgumentException("No hay cambios para guardar.");
        }

        String keyFinal = apiKey != null ? apiKey : valor(RESEND_API_KEY);
        String fromFinal = from != null ? from : remitente();
        if (keyFinal == null || keyFinal.isBlank()) {
            throw new IllegalArgumentException("Ingresa la API key de Resend.");
        }
        if (apiKey != null && !apiKey.startsWith("re_")) {
            throw new IllegalArgumentException("La API key de Resend debe empezar con re_.");
        }

        enviarPrueba(new Resend(keyFinal), fromFinal, correoAdmin,
                "Se guardo la nueva configuracion de correo de NETHINK B2B. Si recibes este mensaje, los envios funcionan.");

        if (apiKey != null) guardar(RESEND_API_KEY, apiKey, "EMAIL");
        if (from != null) guardar(RESEND_FROM, from, "EMAIL");
        return "Configuracion de correo guardada. Enviamos una prueba a " + correoAdmin + ".";
    }

    public String actualizarCloudinary(Map<String, String> body) {
        String name = nuevoValor(body, CLOUDINARY_CLOUD_NAME);
        String key = nuevoValor(body, CLOUDINARY_API_KEY);
        String secret = nuevoValor(body, CLOUDINARY_API_SECRET);
        if (name == null && key == null && secret == null) {
            throw new IllegalArgumentException("No hay cambios para guardar.");
        }

        String nameFinal = name != null ? name : valor(CLOUDINARY_CLOUD_NAME);
        String keyFinal = key != null ? key : valor(CLOUDINARY_API_KEY);
        String secretFinal = secret != null ? secret : valor(CLOUDINARY_API_SECRET);
        pingCloudinary(nameFinal, keyFinal, secretFinal);

        if (name != null) guardar(CLOUDINARY_CLOUD_NAME, name, "CLOUDINARY");
        if (key != null) guardar(CLOUDINARY_API_KEY, key, "CLOUDINARY");
        if (secret != null) guardar(CLOUDINARY_API_SECRET, secret, "CLOUDINARY");
        sincronizarCloudinary();
        return "Configuracion de Cloudinary guardada y verificada.";
    }

    public String probarCorreo(String correoAdmin) {
        enviarPrueba(resend(), remitente(), correoAdmin,
                "Prueba de conexion solicitada desde el panel de administracion.");
        return "Correo de prueba enviado a " + correoAdmin + ".";
    }

    public String probarCloudinary() {
        pingCloudinary(valor(CLOUDINARY_CLOUD_NAME), valor(CLOUDINARY_API_KEY), valor(CLOUDINARY_API_SECRET));
        return "Cloudinary respondio correctamente.";
    }

    /** Valores completos de los campos secretos (solo tras MFA, ver controlador). */
    public Map<String, String> revelarSecretos() {
        Map<String, String> out = new LinkedHashMap<>();
        for (Definicion d : DEFINICIONES) {
            if (!d.secreto()) continue;
            String v = valor(d.clave());
            out.put(d.clave(), v == null ? "" : v);
        }
        return out;
    }

    // ── Internos ───────────────────────────────────────────────────────────

    private void enviarPrueba(Resend client, String from, String destino, String mensaje) {
        if (destino == null || destino.isBlank()) {
            throw new IllegalArgumentException("No se encontro el correo del administrador para la prueba.");
        }
        try {
            client.emails().send(CreateEmailOptions.builder()
                    .from(from)
                    .to(destino)
                    .subject("Prueba de correo - NETHINK B2B")
                    .html("<div style='font-family:Arial,sans-serif;padding:24px'><h2 style='margin-top:0'>Correo operativo</h2><p>"
                            + mensaje + "</p></div>")
                    .build());
        } catch (Exception e) {
            throw new IllegalArgumentException("Resend rechazo el envio: " + mensajeError(e)
                    + ". Revisa la API key y que el dominio del remitente este verificado.");
        }
    }

    private void pingCloudinary(String name, String key, String secret) {
        if (isBlank(name) || isBlank(key) || isBlank(secret)) {
            throw new IllegalArgumentException("Completa cloud name, API key y API secret de Cloudinary.");
        }
        try {
            new Cloudinary(ObjectUtils.asMap(
                    "cloud_name", name.trim(), "api_key", key.trim(), "api_secret", secret.trim()
            )).api().ping(ObjectUtils.emptyMap());
        } catch (Exception e) {
            throw new IllegalArgumentException("Cloudinary rechazo las credenciales: " + mensajeError(e));
        }
    }

    private void guardar(String clave, String valor, String tipo) {
        Configuracion config = repo.findByClave(clave).orElseGet(Configuracion::new);
        config.setClave(clave);
        config.setValor(valor.trim());
        config.setTipo(tipo);
        config.setEstado("ACTIVO");
        repo.save(config);
    }

    /** Devuelve el valor enviado solo si es un cambio real (no vacio ni la mascara mostrada). */
    private String nuevoValor(Map<String, String> body, String clave) {
        if (body == null) return null;
        String v = body.get(clave);
        if (v == null) return null;
        v = v.trim();
        if (v.isEmpty() || v.contains("•")) return null;
        return v;
    }

    private Optional<String> valorBd(String clave) {
        return repo.findByClave(clave)
                .filter(c -> c.getValor() != null && !c.getValor().isBlank())
                .filter(c -> c.getEstado() == null || !"INACTIVO".equalsIgnoreCase(c.getEstado()))
                .map(Configuracion::getValor);
    }

    private String valorEntorno(String clave) {
        return DEFINICIONES.stream()
                .filter(d -> d.clave().equals(clave))
                .findFirst()
                .map(d -> env.getProperty(d.propiedadEntorno()))
                .filter(v -> !v.isBlank())
                .orElse(null);
    }

    static String enmascarar(String valor) {
        String v = valor.trim();
        if (v.length() <= 8) return "••••••••";
        return v.substring(0, 4) + "••••••••" + v.substring(v.length() - 4);
    }

    private static String mensajeError(Exception e) {
        String m = e.getMessage();
        return m == null || m.isBlank() ? e.getClass().getSimpleName() : m;
    }

    private static boolean isBlank(String v) { return v == null || v.isBlank(); }

    private static String vacioANull(String v) { return isBlank(v) ? null : v.trim(); }

    public record ConfiguracionActualizadaEvent(String clave) {}
}
