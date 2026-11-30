package com.nethink.b2b.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import com.nethink.b2b.dto.request.RegistrarEvaluacionRequest;
import com.nethink.b2b.dto.response.EvaluacionResponse;
import com.nethink.b2b.service.EvaluacionService;
import jakarta.validation.Valid;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/evaluaciones")
public class EvaluacionController {

    private final EvaluacionService evaluacionService;

    public EvaluacionController(
            EvaluacionService evaluacionService) {

        this.evaluacionService = evaluacionService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public EvaluacionResponse registrar(

            @Valid
            @RequestBody
            RegistrarEvaluacionRequest request, Principal principal){

        return evaluacionService
                .registrarEvaluacion(request, principal.getName());
    }


    /** Estado de evaluacion de una solicitud (datos para la pantalla de calificar). */
    @GetMapping("/solicitud/{idSolicitud}")
    public java.util.Map<String, Object> resumen(@PathVariable Integer idSolicitud, Principal principal) {
        return evaluacionService.resumenSolicitud(idSolicitud, principal.getName());
    }

    /** {idSolicitud: promedio} de las solicitudes ya evaluadas por el cliente. */
    @GetMapping("/mis-evaluadas")
    public java.util.Map<Integer, Double> misEvaluadas(Principal principal) {
        return evaluacionService.evaluadasPorCliente(principal.getName());
    }

    /** Evaluaciones recibidas por el proveedor autenticado. */
    @GetMapping("/proveedor")
    public java.util.Map<String, Object> recibidas(Principal principal) {
        return evaluacionService.recibidasPorProveedor(principal.getName());
    }
}
