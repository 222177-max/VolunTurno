-- VolunTurno: portal del voluntario. Mantener intactas las migraciones anteriores.
-- Las cuentas anteriores quedan verificadas; los nuevos registros nacen pendientes.
ALTER TABLE usuarios ADD COLUMN correo_verificado TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE usuarios ADD COLUMN sesion_version INT NOT NULL DEFAULT 0;
ALTER TABLE notificaciones ADD COLUMN id_turno INT NULL;
ALTER TABLE notificaciones ADD CONSTRAINT fk_notificacion_turno FOREIGN KEY (id_turno) REFERENCES turnos(id_turno);

CREATE TABLE tokens_cuenta (
  id_token INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id_usuario INT NOT NULL,
  tipo ENUM('verificar','recuperar') NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  vence_en DATETIME NOT NULL,
  usado_en DATETIME NULL,
  fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token_usuario (id_usuario, tipo),
  CONSTRAINT fk_tokens_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE organizaciones (
  id_organizacion INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  codigo VARCHAR(24) NOT NULL UNIQUE,
  tipo VARCHAR(100) NOT NULL,
  ciudad VARCHAR(150) NOT NULL,
  correo_contacto VARCHAR(150) NULL,
  descripcion TEXT NULL,
  id_coordinador INT NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_org_coordinador FOREIGN KEY (id_coordinador) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE miembros_organizacion (
  id_organizacion INT NOT NULL,
  id_usuario INT NOT NULL,
  rol_miembro ENUM('voluntario','coordinador') NOT NULL,
  fecha_ingreso TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_organizacion, id_usuario),
  CONSTRAINT fk_miembros_org FOREIGN KEY (id_organizacion) REFERENCES organizaciones(id_organizacion),
  CONSTRAINT fk_miembros_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE solicitudes_organizacion (
  id_solicitud INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id_organizacion INT NOT NULL,
  id_usuario INT NOT NULL,
  estado ENUM('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente',
  fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  fecha_respuesta TIMESTAMP NULL,
  UNIQUE KEY uq_solicitud_org_usuario (id_organizacion, id_usuario),
  CONSTRAINT fk_solicitudes_org FOREIGN KEY (id_organizacion) REFERENCES organizaciones(id_organizacion),
  CONSTRAINT fk_solicitudes_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
