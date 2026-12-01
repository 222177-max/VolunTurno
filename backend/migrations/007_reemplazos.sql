-- VolunTurno: historial de reemplazos de asignaciones rechazadas.
-- EJECUTAR en MySQL Workbench con la conexion administrativa (root).
-- Se recomienda respaldar MySQL antes de ejecutar por primera vez.
-- No borra ni modifica asignaciones existentes.
USE volunturno;

CREATE TABLE IF NOT EXISTS reemplazos (
  id_reemplazo INT NOT NULL AUTO_INCREMENT,
  id_asignacion_origen INT NOT NULL,
  id_asignacion_nueva INT NOT NULL,
  id_organizacion INT NOT NULL,
  id_coordinador INT NOT NULL,
  fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_reemplazo),
  UNIQUE KEY uq_reemplazos_origen (id_asignacion_origen),
  UNIQUE KEY uq_reemplazos_nueva (id_asignacion_nueva),
  KEY idx_reemplazos_org_fecha (id_organizacion, fecha_registro),
  CONSTRAINT fk_reemplazos_origen
    FOREIGN KEY (id_asignacion_origen) REFERENCES asignaciones (id_asignacion)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_reemplazos_nueva
    FOREIGN KEY (id_asignacion_nueva) REFERENCES asignaciones (id_asignacion)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_reemplazos_organizacion
    FOREIGN KEY (id_organizacion) REFERENCES organizaciones (id_organizacion)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_reemplazos_coordinador
    FOREIGN KEY (id_coordinador) REFERENCES usuarios (id_usuario)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SHOW COLUMNS FROM reemplazos;
SHOW INDEX FROM reemplazos;
