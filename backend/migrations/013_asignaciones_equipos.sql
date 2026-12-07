-- Origen histórico de las asignaciones grupales. Salir de un equipo no elimina asignaciones.
CREATE TABLE asignaciones_equipo (
  id_asignacion INT NOT NULL PRIMARY KEY,
  id_equipo INT NOT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_asignaciones_equipo (id_equipo),
  CONSTRAINT fk_ae_asignacion FOREIGN KEY (id_asignacion) REFERENCES asignaciones(id_asignacion) ON DELETE CASCADE,
  CONSTRAINT fk_ae_equipo FOREIGN KEY (id_equipo) REFERENCES equipos(id_equipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
