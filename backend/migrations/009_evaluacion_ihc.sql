CREATE TABLE IF NOT EXISTS ihc_configuracion (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  sam_activo TINYINT(1) NOT NULL DEFAULT 0,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (id = 1),
  CHECK (sam_activo IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO ihc_configuracion (id, sam_activo) VALUES (1, 0)
ON DUPLICATE KEY UPDATE id = id;
CREATE TABLE IF NOT EXISTS ihc_evaluaciones_sam (
  id_evaluacion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clave_envio CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  rol ENUM('admin','coordinador','voluntario') NOT NULL,
  modulo VARCHAR(32) NOT NULL,
  valencia TINYINT UNSIGNED NOT NULL,
  activacion TINYINT UNSIGNED NOT NULL,
  dominio TINYINT UNSIGNED NOT NULL,
  resultado ENUM('completado','no_completado') NOT NULL,
  paso VARCHAR(32) NOT NULL,
  comentario VARCHAR(400) NOT NULL DEFAULT '',
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ihc_envio (clave_envio),
  KEY ix_ihc_fecha (fecha, id_evaluacion),
  KEY ix_ihc_modulo_rol (modulo, rol, fecha),
  CHECK (valencia BETWEEN 1 AND 5),
  CHECK (activacion BETWEEN 1 AND 5),
  CHECK (dominio BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
