CREATE TABLE IF NOT EXISTS eventos_favoritos (
  id_usuario INT NOT NULL,
  id_turno INT NOT NULL,
  fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario,id_turno),
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  FOREIGN KEY (id_turno) REFERENCES turnos(id_turno) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS solicitudes_participacion (
  id_solicitud INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id_turno INT NOT NULL,
  id_usuario INT NOT NULL,
  estado ENUM('pendiente','aprobada','rechazada','cancelada') NOT NULL DEFAULT 'pendiente',
  fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_respuesta TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_participacion (id_turno,id_usuario),
  KEY idx_participacion_usuario (id_usuario,estado),
  FOREIGN KEY (id_turno) REFERENCES turnos(id_turno),
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
