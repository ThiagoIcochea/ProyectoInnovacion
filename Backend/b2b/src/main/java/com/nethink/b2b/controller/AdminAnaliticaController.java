package com.nethink.b2b.controller;

import com.nethink.b2b.service.AnaliticaAdminService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Analitica del dashboard admin. Bajo /api/solicitudes/admin/** => ROLE_ADMIN en SecurityConfig. */
@RestController
@RequestMapping("/api/solicitudes/admin/analitica")
public class AdminAnaliticaController {

    private final AnaliticaAdminService service;

    public AdminAnaliticaController(AnaliticaAdminService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> resumen(@RequestParam(defaultValue = "6") int meses) {
        return service.resumen(meses);
    }
}
