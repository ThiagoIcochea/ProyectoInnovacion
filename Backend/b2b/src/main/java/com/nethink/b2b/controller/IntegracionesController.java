package com.nethink.b2b.controller;

import com.nethink.b2b.service.IntegracionesService;
import com.nethink.b2b.service.MfaService;
import java.security.Principal;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Credenciales de correo (Resend) y Cloudinary para el administrador.
 * Bajo /api/config/** por lo que SecurityConfig ya exige ROLE_ADMIN.
 * Los secretos nunca se devuelven completos.
 */
@RestController
@RequestMapping("/api/config/integraciones")
public class IntegracionesController {

    private final IntegracionesService service;
    private final MfaService mfaService;

    public IntegracionesController(IntegracionesService service, MfaService mfaService) {
        this.service = service;
        this.mfaService = mfaService;
    }

    @GetMapping
    public Map<String, Object> estado() {
        return service.estado();
    }

    @PutMapping("/correo")
    public Map<String, String> actualizarCorreo(
            @RequestBody Map<String, String> body,
            Principal principal,
            @RequestHeader(value = "X-MFA-Authorization", required = false) String mfaActionToken
    ) {
        mfaService.consumeActionToken(mfaActionToken, principal.getName(), MfaService.PURPOSE_ADMIN_ACTION);
        return Map.of("message", service.actualizarCorreo(body, principal.getName()));
    }

    @PutMapping("/cloudinary")
    public Map<String, String> actualizarCloudinary(
            @RequestBody Map<String, String> body,
            Principal principal,
            @RequestHeader(value = "X-MFA-Authorization", required = false) String mfaActionToken
    ) {
        mfaService.consumeActionToken(mfaActionToken, principal.getName(), MfaService.PURPOSE_ADMIN_ACTION);
        return Map.of("message", service.actualizarCloudinary(body));
    }

    /** Muestra los secretos completos; cada consulta consume una verificacion MFA. */
    @PostMapping("/revelar")
    public Map<String, String> revelar(
            Principal principal,
            @RequestHeader(value = "X-MFA-Authorization", required = false) String mfaActionToken
    ) {
        mfaService.consumeActionToken(mfaActionToken, principal.getName(), MfaService.PURPOSE_ADMIN_ACTION);
        return service.revelarSecretos();
    }

    @PostMapping("/correo/probar")
    public ResponseEntity<Map<String, String>> probarCorreo(Principal principal) {
        return ResponseEntity.ok(Map.of("message", service.probarCorreo(principal.getName())));
    }

    @PostMapping("/cloudinary/probar")
    public ResponseEntity<Map<String, String>> probarCloudinary() {
        return ResponseEntity.ok(Map.of("message", service.probarCloudinary()));
    }
}
