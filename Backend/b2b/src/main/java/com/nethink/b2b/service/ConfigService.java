/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package com.nethink.b2b.service;

import com.nethink.b2b.dto.response.ConfiguracionResponse;
import com.nethink.b2b.entity.Configuracion;
import com.nethink.b2b.repository.ConfiguracionRepository;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;


@Service
public class ConfigService {

    @Autowired
    private ConfiguracionRepository repo;

    @Autowired(required = false)
    private org.springframework.context.ApplicationEventPublisher events;

    private void guardar(Configuracion config) {
        repo.save(config);
        if (events != null) {
            events.publishEvent(new IntegracionesService.ConfiguracionActualizadaEvent(config.getClave()));
        }
    }

    public String getValor(String clave) {
        return repo.findByClave(clave)
                .map(Configuracion::getValor)
                .orElse(null);
    }

    public void actualizar(String clave, String valor) {
        Configuracion config = repo.findByClave(clave)
                .orElse(new Configuracion());

        config.setClave(clave);
        config.setValor(valor);

        guardar(config);
    }

    public void crear(String clave, String valor, String tipo, String estado) {
        if (clave == null || clave.isBlank()) {
            throw new RuntimeException("La clave de configuración es obligatoria");
        }

        String normalizedClave = normalizarClave(clave.trim());
        Configuracion config = repo.findByClave(normalizedClave)
                .orElse(new Configuracion());

        config.setClave(normalizedClave);
        config.setValor(valor);
        config.setTipo(normalizarTipo(tipo));
        config.setEstado(normalizarEstado(estado));

        guardar(config);
    }

    public void eliminar(Integer id) {
        repo.deleteById(id);
        if (events != null) {
            events.publishEvent(new IntegracionesService.ConfiguracionActualizadaEvent(null));
        }
    }
    
    public List<ConfiguracionResponse> listar() {

    return repo.findAll()
            .stream()
            // Correo y Cloudinary se gestionan en su propio panel con valores enmascarados.
            .filter(config -> config.getClave() == null
                    || !IntegracionesService.CLAVES.contains(config.getClave().toUpperCase(Locale.ROOT)))
            .map(config -> {

                boolean testeable =
                        "API".equals(config.getTipo())
                        || "URL".equals(config.getTipo())
                        || "IA".equals(config.getTipo())
                        || "API_REST".equals(config.getTipo())
                        || "API_IA".equals(config.getTipo());

                boolean secreto = esSecreto(config);
                ConfiguracionResponse res = new ConfiguracionResponse(
                        config.getId(),
                        config.getClave(),
                        secreto && config.getValor() != null && !config.getValor().isBlank()
                                ? IntegracionesService.enmascarar(config.getValor())
                                : config.getValor(),
                        testeable,
                        config.getEstado(),
                        config.getTipo()
                );
                res.setSecreto(secreto);
                return res;
            })
            .toList();
}
    
    /** Claves, tokens y contraseñas se listan enmascarados; se revelan con MFA. */
    public static boolean esSecreto(Configuracion config) {
        String clave = config.getClave() == null ? "" : config.getClave().toUpperCase(Locale.ROOT);
        String tipo = config.getTipo() == null ? "" : config.getTipo().toUpperCase(Locale.ROOT);
        String valor = config.getValor() == null ? "" : config.getValor().trim();
        if (valor.startsWith("http://") || valor.startsWith("https://")) {
            return false;
        }
        return tipo.equals("KEY") || tipo.equals("SECRET") || tipo.equals("TOKEN")
                || tipo.equals("IA") || tipo.equals("API_IA")
                || clave.startsWith("AI_")
                || clave.matches(".*(KEY|TOKEN|SECRET|PASSWORD|PASS|PWD|CREDENTIAL).*")
                || valor.matches("^(gsk_|re_|sk_|pk_|xai-|AKIA).+");
    }

    public String revelar(Integer id) {
        return repo.findById(id).map(Configuracion::getValor).orElseThrow(
                () -> new RuntimeException("Configuracion no encontrada"));
    }

    public void actualizarValor(Integer id, String valor) {
        actualizarDatos(id, null, valor, null, null);
    }

    public void actualizarDatos(Integer id, String clave, String valor, String tipo, String estado) {

        Configuracion config = repo.findById(id).orElseThrow();

        if (clave != null) {
            config.setClave(normalizarClave(clave.trim()));
        }

        // El listado devuelve los secretos enmascarados: si vuelve la mascara, no es un cambio.
        if (valor != null && !valor.contains("\u2022")) {
            config.setValor(valor);
        }

        if (tipo != null && !tipo.isBlank()) {
            config.setTipo(normalizarTipo(tipo));
        }

        if (estado != null && !estado.isBlank()) {
            config.setEstado(normalizarEstado(estado));
        }

        guardar(config);
    }
    
private String normalizarClave(String clave) {
        if (clave == null || clave.isBlank()) {
            return null;
        }

        String normalized = clave.trim().toUpperCase(Locale.ROOT);

        return switch (normalized) {
            case "CLOUDINARY" -> "CLOUDINARY";
            case "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET" -> normalized;
            case "EMAIL", "MAIL", "SMTP", "RESEND" -> "EMAIL";
            case "DOMINIO", "DOMAIN" -> "DOMINIO";
            case "API", "API_REST", "API_IA", "IA" -> "API";
            case "URL" -> "URL";
            default -> normalized;
        };
    }

    private String normalizarTipo(String tipo) {
        if (tipo == null || tipo.isBlank()) {
            return "CONFIG";
        }

        String normalized = tipo.trim().toUpperCase(Locale.ROOT);

        return switch (normalized) {
            case "CLOUDINARY" -> "CLOUDINARY";
            case "DOMINIO", "DOMAIN" -> "DOMINIO";
            case "EMAIL", "MAIL", "SMTP", "RESEND" -> "EMAIL";
            case "API", "API_REST", "API_IA", "IA" -> "API";
            case "URL" -> "URL";
            case "CONFIG", "CONFIGURACION" -> "CONFIG";
            default -> normalized;
        };
    }

    private String normalizarEstado(String estado) {
        if (estado == null || estado.isBlank()) {
            return "ACTIVO";
        }

        return estado.trim().toUpperCase(Locale.ROOT);
    }

    public String probarConexion(Integer id) {

    Configuracion config =
            repo.findById(id)
            .orElseThrow();

    String tipo = config.getTipo();
    String valor = config.getValor();

    try {

        org.springframework.web.client.RestTemplate rest =
                new org.springframework.web.client.RestTemplate();

        org.springframework.http.ResponseEntity<String> response;

        if (
            tipo.equals("API")
            || tipo.equals("IA")
            || tipo.equals("API_REST")
            || tipo.equals("API_IA")
        ) {

            response = rest.getForEntity(
                    valor,
                    String.class
            );

        } else if (
            tipo.equals("URL")
        ) {

            response = rest.getForEntity(
                    valor,
                    String.class
            );

        } else {

            config.setEstado("INACTIVO");

            repo.save(config);

            return "NO_TESTEABLE";
        }

        int status =
                response.getStatusCode().value();
        
        

        if (status >= 200 && status < 400) {

            config.setEstado("ACTIVO");

            repo.save(config);

            return "OK";
        }

        config.setEstado("INACTIVO");

        repo.save(config);

        return "ERROR";

    } catch (Exception e) {

        config.setEstado("INACTIVO");

        repo.save(config);

        return "ERROR";
    }
}
}
