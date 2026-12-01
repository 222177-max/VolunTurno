-- VolunTurno: vincular equipos a organizaciones.
-- EJECUTAR UNA SOLA VEZ en MySQL Workbench, mediante una conexion con permisos ALTER.
-- No elimina datos; los equipos anteriores quedan con id_organizacion NULL
-- y no serán visibles desde el panel del coordinador hasta clasificarlos.
-- Antes de ejecutar, confirmar que exista un respaldo completo de MySQL.
USE volunturno;

ALTER TABLE equipos
  ADD COLUMN id_organizacion INT NULL,
  ADD INDEX idx_equipos_organizacion_activo (id_organizacion, activo),
  ADD CONSTRAINT fk_equipos_organizacion
    FOREIGN KEY (id_organizacion)
    REFERENCES organizaciones (id_organizacion)
    ON UPDATE RESTRICT ON DELETE RESTRICT;

-- Verificar que la columna existe y que los equipos históricos siguen presentes.
SELECT id_equipo, nombre, activo, id_organizacion FROM equipos ORDER BY id_equipo;
