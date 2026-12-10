ALTER TABLE work_order_photos
    DROP CONSTRAINT IF EXISTS work_order_photos_mime_type_check;

ALTER TABLE work_order_photos
    ADD CONSTRAINT work_order_photos_mime_type_check
    CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'));
