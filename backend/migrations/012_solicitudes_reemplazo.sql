CREATE TABLE IF NOT EXISTS solicitudes_reemplazo (
  id_solicitud INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id_asignacion_origen INT NOT NULL,
  id_usuario_destino INT NOT NULL,
  id_solicitante INT NOT NULL,
  estado ENUM('pendiente','aceptada','rechazada','cancelada') NOT NULL DEFAULT 'pendiente',
  id_reemplazo INT NULL,
  fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_respuesta TIMESTAMP NULL DEFAULT NULL,
  KEY idx_sr_origen (id_asignacion_origen,estado),
  KEY idx_sr_destino (id_usuario_destino,estado),
  FOREIGN KEY (id_asignacion_origen) REFERENCES asignaciones(id_asignacion),
  FOREIGN KEY (id_usuario_destino) REFERENCES usuarios(id_usuario),
  FOREIGN KEY (id_solicitante) REFERENCES usuarios(id_usuario),
  FOREIGN KEY (id_reemplazo) REFERENCES reemplazos(id_reemplazo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
