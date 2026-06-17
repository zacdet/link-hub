-- Add 'timer' to link_type enum
ALTER TYPE public.link_type ADD VALUE 'timer';

-- Add target_date to links table
ALTER TABLE public.links ADD COLUMN target_date TIMESTAMP WITH TIME ZONE;
