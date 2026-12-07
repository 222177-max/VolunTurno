ALTER TABLE turnos
 ADD COLUMN minimo_confirmados INT NULL DEFAULT NULL,
 ADD COLUMN iniciado_en DATETIME NULL DEFAULT NULL,
 ADD COLUMN finalizado_en DATETIME NULL DEFAULT NULL,
 ADD COLUMN motivo_ciclo VARCHAR(500) NULL DEFAULT NULL,
 ADD COLUMN reprogramado_a INT NULL DEFAULT NULL,
 ADD CONSTRAINT fk_turno_reprogramado FOREIGN KEY (reprogramado_a) REFERENCES turnos(id_turno),
 ADD INDEX idx_turno_ciclo (estado, fecha, hora_inicio, iniciado_en);
