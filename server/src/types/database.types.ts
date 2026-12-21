export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audio_generations: {
        Row: {
          audio_type: string
          completed_at: string | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          file_path: string | null
          id: string
          model_config: Json | null
          model_name: string
          prompt: string
          shot_id: string
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          audio_type: string
          completed_at?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          file_path?: string | null
          id?: string
          model_config?: Json | null
          model_name: string
          prompt: string
          shot_id: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          audio_type?: string
          completed_at?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          file_path?: string | null
          id?: string
          model_config?: Json | null
          model_name?: string
          prompt?: string
          shot_id?: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audio_generations_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      final_videos: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          generation_time_ms: number | null
          id: string
          output_video_path: string | null
          project_id: string
          render_settings: Json | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          generation_time_ms?: number | null
          id?: string
          output_video_path?: string | null
          project_id: string
          render_settings?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          generation_time_ms?: number | null
          id?: string
          output_video_path?: string | null
          project_id?: string
          render_settings?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "final_videos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      image_generations: {
        Row: {
          cfg_scale: number | null
          comfyui_job_id: string | null
          completed_at: string | null
          created_at: string
          error_message: string | null
          frame_type: string
          generation_time_ms: number | null
          height: number | null
          id: string
          input_image_path: string | null
          is_active: boolean
          is_approved: boolean
          model_name: string | null
          negative_prompt: string | null
          output_image_path: string | null
          project_id: string | null
          prompt: string
          seed: number | null
          shot_id: string
          started_at: string | null
          status: string
          steps: number | null
          updated_at: string
          width: number | null
          workflow_path: string | null
        }
        Insert: {
          cfg_scale?: number | null
          comfyui_job_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          frame_type?: string
          generation_time_ms?: number | null
          height?: number | null
          id?: string
          input_image_path?: string | null
          is_active?: boolean
          is_approved?: boolean
          model_name?: string | null
          negative_prompt?: string | null
          output_image_path?: string | null
          project_id?: string | null
          prompt: string
          seed?: number | null
          shot_id: string
          started_at?: string | null
          status?: string
          steps?: number | null
          updated_at?: string
          width?: number | null
          workflow_path?: string | null
        }
        Update: {
          cfg_scale?: number | null
          comfyui_job_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          frame_type?: string
          generation_time_ms?: number | null
          height?: number | null
          id?: string
          input_image_path?: string | null
          is_active?: boolean
          is_approved?: boolean
          model_name?: string | null
          negative_prompt?: string | null
          output_image_path?: string | null
          project_id?: string | null
          prompt?: string
          seed?: number | null
          shot_id?: string
          started_at?: string | null
          status?: string
          steps?: number | null
          updated_at?: string
          width?: number | null
          workflow_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "image_generations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "image_generations_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          default_duration_seconds: number | null
          default_fps: number | null
          default_height: number | null
          default_video_mode: string
          default_width: number | null
          description: string | null
          id: string
          initial_reference_asset_id: string | null
          name: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_duration_seconds?: number | null
          default_fps?: number | null
          default_height?: number | null
          default_video_mode?: string
          default_width?: number | null
          description?: string | null
          id?: string
          initial_reference_asset_id?: string | null
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_duration_seconds?: number | null
          default_fps?: number | null
          default_height?: number | null
          default_video_mode?: string
          default_width?: number | null
          description?: string | null
          id?: string
          initial_reference_asset_id?: string | null
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_initial_reference_asset_id_fkey"
            columns: ["initial_reference_asset_id"]
            isOneToOne: false
            referencedRelation: "reference_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      reference_assets: {
        Row: {
          asset_type: string
          created_at: string
          description: string | null
          file_path: string
          id: string
          name: string
          project_id: string
        }
        Insert: {
          asset_type: string
          created_at?: string
          description?: string | null
          file_path: string
          id?: string
          name: string
          project_id: string
        }
        Update: {
          asset_type?: string
          created_at?: string
          description?: string | null
          file_path?: string
          id?: string
          name?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reference_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      sfx_generations: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          output_audio_path: string | null
          prompt: string
          sfx_type: string | null
          shot_id: string
          status: string
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          output_audio_path?: string | null
          prompt: string
          sfx_type?: string | null
          shot_id: string
          status?: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          output_audio_path?: string | null
          prompt?: string
          sfx_type?: string | null
          shot_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sfx_generations_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      shot_reference_assets: {
        Row: {
          reference_asset_id: string
          shot_id: string
        }
        Insert: {
          reference_asset_id: string
          shot_id: string
        }
        Update: {
          reference_asset_id?: string
          shot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_reference_assets_reference_asset_id_fkey"
            columns: ["reference_asset_id"]
            isOneToOne: false
            referencedRelation: "reference_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shot_reference_assets_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
      shots: {
        Row: {
          active_first_frame_generation_id: string | null
          active_last_frame_generation_id: string | null
          ambience_prompt: string | null
          ambience_volume: number
          audio_volume: number
          created_at: string
          dialogue_speed: number
          dialogue_text: string | null
          dialogue_voice: string | null
          dialogue_volume: number
          duration_seconds: number
          first_frame_prompt: string | null
          fps: number | null
          generate_ambience: boolean
          generate_dialogue: boolean
          generate_frames: boolean
          generate_music: boolean
          generate_sfx: boolean
          height: number | null
          id: string
          image_cfg_scale: number | null
          image_height: number | null
          image_model_name: string | null
          image_negative_prompt: string | null
          image_seed: number | null
          image_steps: number | null
          image_width: number | null
          input_image_path: string | null
          last_frame_path: string | null
          last_frame_prompt: string | null
          music_prompt: string | null
          music_volume: number
          negative_prompt: string | null
          project_id: string
          selected_video_generation_id: string | null
          sfx_prompt: string | null
          sfx_volume: number
          shot_number: number
          status: string
          updated_at: string
          video_mode: string | null
          video_prompt: string | null
          width: number | null
        }
        Insert: {
          active_first_frame_generation_id?: string | null
          active_last_frame_generation_id?: string | null
          ambience_prompt?: string | null
          ambience_volume?: number
          audio_volume?: number
          created_at?: string
          dialogue_speed?: number
          dialogue_text?: string | null
          dialogue_voice?: string | null
          dialogue_volume?: number
          duration_seconds?: number
          first_frame_prompt?: string | null
          fps?: number | null
          generate_ambience?: boolean
          generate_dialogue?: boolean
          generate_frames?: boolean
          generate_music?: boolean
          generate_sfx?: boolean
          height?: number | null
          id?: string
          image_cfg_scale?: number | null
          image_height?: number | null
          image_model_name?: string | null
          image_negative_prompt?: string | null
          image_seed?: number | null
          image_steps?: number | null
          image_width?: number | null
          input_image_path?: string | null
          last_frame_path?: string | null
          last_frame_prompt?: string | null
          music_prompt?: string | null
          music_volume?: number
          negative_prompt?: string | null
          project_id: string
          selected_video_generation_id?: string | null
          sfx_prompt?: string | null
          sfx_volume?: number
          shot_number: number
          status?: string
          updated_at?: string
          video_mode?: string | null
          video_prompt?: string | null
          width?: number | null
        }
        Update: {
          active_first_frame_generation_id?: string | null
          active_last_frame_generation_id?: string | null
          ambience_prompt?: string | null
          ambience_volume?: number
          audio_volume?: number
          created_at?: string
          dialogue_speed?: number
          dialogue_text?: string | null
          dialogue_voice?: string | null
          dialogue_volume?: number
          duration_seconds?: number
          first_frame_prompt?: string | null
          fps?: number | null
          generate_ambience?: boolean
          generate_dialogue?: boolean
          generate_frames?: boolean
          generate_music?: boolean
          generate_sfx?: boolean
          height?: number | null
          id?: string
          image_cfg_scale?: number | null
          image_height?: number | null
          image_model_name?: string | null
          image_negative_prompt?: string | null
          image_seed?: number | null
          image_steps?: number | null
          image_width?: number | null
          input_image_path?: string | null
          last_frame_path?: string | null
          last_frame_prompt?: string | null
          music_prompt?: string | null
          music_volume?: number
          negative_prompt?: string | null
          project_id?: string
          selected_video_generation_id?: string | null
          sfx_prompt?: string | null
          sfx_volume?: number
          shot_number?: number
          status?: string
          updated_at?: string
          video_mode?: string | null
          video_prompt?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shots_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shots_selected_video_generation_id_fkey"
            columns: ["selected_video_generation_id"]
            isOneToOne: false
            referencedRelation: "video_generations"
            referencedColumns: ["id"]
          },
        ]
      }
      video_generations: {
        Row: {
          actual_last_frame_path: string | null
          comfyui_job_id: string | null
          completed_at: string | null
          created_at: string
          duration_seconds: number | null
          error_message: string | null
          first_frame_path: string | null
          fps: number | null
          generation_mode: string
          generation_time_ms: number | null
          height: number | null
          id: string
          input_image_path: string | null
          last_frame_path: string | null
          model_name: string | null
          negative_prompt: string | null
          output_video_path: string | null
          prompt: string
          queued_at: string | null
          seed: number | null
          shot_id: string
          started_at: string | null
          status: string
          target_last_frame_generation_id: string | null
          target_last_frame_path: string | null
          width: number | null
          workflow_path: string | null
        }
        Insert: {
          actual_last_frame_path?: string | null
          comfyui_job_id?: string | null
          completed_at?: string | null
          created_at?: string
          duration_seconds?: number | null
          error_message?: string | null
          first_frame_path?: string | null
          fps?: number | null
          generation_mode?: string
          generation_time_ms?: number | null
          height?: number | null
          id?: string
          input_image_path?: string | null
          last_frame_path?: string | null
          model_name?: string | null
          negative_prompt?: string | null
          output_video_path?: string | null
          prompt: string
          queued_at?: string | null
          seed?: number | null
          shot_id: string
          started_at?: string | null
          status?: string
          target_last_frame_generation_id?: string | null
          target_last_frame_path?: string | null
          width?: number | null
          workflow_path?: string | null
        }
        Update: {
          actual_last_frame_path?: string | null
          comfyui_job_id?: string | null
          completed_at?: string | null
          created_at?: string
          duration_seconds?: number | null
          error_message?: string | null
          first_frame_path?: string | null
          fps?: number | null
          generation_mode?: string
          generation_time_ms?: number | null
          height?: number | null
          id?: string
          input_image_path?: string | null
          last_frame_path?: string | null
          model_name?: string | null
          negative_prompt?: string | null
          output_video_path?: string | null
          prompt?: string
          queued_at?: string | null
          seed?: number | null
          shot_id?: string
          started_at?: string | null
          status?: string
          target_last_frame_generation_id?: string | null
          target_last_frame_path?: string | null
          width?: number | null
          workflow_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_generations_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_generations_target_last_frame_generation_id_fkey"
            columns: ["target_last_frame_generation_id"]
            isOneToOne: false
            referencedRelation: "image_generations"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_generations: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          language: string | null
          output_audio_path: string | null
          prompt: string | null
          script: string
          shot_id: string
          status: string
          voice_name: string | null
          voice_settings: Json | null
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          language?: string | null
          output_audio_path?: string | null
          prompt?: string | null
          script: string
          shot_id: string
          status?: string
          voice_name?: string | null
          voice_settings?: Json | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          language?: string | null
          output_audio_path?: string | null
          prompt?: string | null
          script?: string
          shot_id?: string
          status?: string
          voice_name?: string | null
          voice_settings?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "voice_generations_shot_id_fkey"
            columns: ["shot_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
