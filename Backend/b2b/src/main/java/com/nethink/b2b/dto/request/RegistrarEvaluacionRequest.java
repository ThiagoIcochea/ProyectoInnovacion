package com.nethink.b2b.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public class RegistrarEvaluacionRequest {

    @NotNull
    private Integer idSolicitud;

    @NotNull(message = "Completa todas las calificaciones.")
    @Min(value = 1, message = "Las calificaciones van de 1 a 5.")
    @Max(value = 5, message = "Las calificaciones van de 1 a 5.")
    private Integer estrellasServicio;

    @NotNull(message = "Completa todas las calificaciones.")
    @Min(value = 1, message = "Las calificaciones van de 1 a 5.")
    @Max(value = 5, message = "Las calificaciones van de 1 a 5.")
    private Integer estrellasCalidad;

    @NotNull(message = "Completa todas las calificaciones.")
    @Min(value = 1, message = "Las calificaciones van de 1 a 5.")
    @Max(value = 5, message = "Las calificaciones van de 1 a 5.")
    private Integer estrellasTiempo;

    @NotNull(message = "Completa todas las calificaciones.")
    @Min(value = 1, message = "Las calificaciones van de 1 a 5.")
    @Max(value = 5, message = "Las calificaciones van de 1 a 5.")
    private Integer estrellasComunicacion;

    private String comentario;

   

    public Integer getIdSolicitud() {
        return idSolicitud;
    }

    public void setIdSolicitud(Integer idSolicitud) {
        this.idSolicitud = idSolicitud;
    }

    public Integer getEstrellasServicio() {
        return estrellasServicio;
    }

    public void setEstrellasServicio(Integer estrellasServicio) {
        this.estrellasServicio = estrellasServicio;
    }

    public Integer getEstrellasCalidad() {
        return estrellasCalidad;
    }

    public void setEstrellasCalidad(Integer estrellasCalidad) {
        this.estrellasCalidad = estrellasCalidad;
    }

    public Integer getEstrellasTiempo() {
        return estrellasTiempo;
    }

    public void setEstrellasTiempo(Integer estrellasTiempo) {
        this.estrellasTiempo = estrellasTiempo;
    }

    public Integer getEstrellasComunicacion() {
        return estrellasComunicacion;
    }

    public void setEstrellasComunicacion(Integer estrellasComunicacion) {
        this.estrellasComunicacion = estrellasComunicacion;
    }

    public String getComentario() {
        return comentario;
    }

    public void setComentario(String comentario) {
        this.comentario = comentario;
    }
}