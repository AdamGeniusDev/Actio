import * as HttpStatusCodes from "stoker/http-status-codes";

import { errorJsonMessage } from "@/lib/json-message";
import { parseMomentsFromText, parseTaskFromAudio, parseTaskFromText, transcribeWithGroqWhisper } from "@/lib/llm";
import type { AppRouteHandler } from "@/lib/types";
import type { ParseMoments, ParseTask, ParseTaskAudio, TranscribeAudio } from "./ai.routes";

export const parseTaskHandler: AppRouteHandler<ParseTask> = async (c) => {
  const { text, now } = c.req.valid("json");

  try {
    const result = await parseTaskFromText(text, now);
    return c.json(result, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec du parsing IA: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "L'assistant IA est momentanément indisponible, réessayez ou créez la tâche manuellement.",
    });
  }
};

export const parseMomentsHandler: AppRouteHandler<ParseMoments> = async (c) => {
  const { text, now } = c.req.valid("json");

  try {
    return c.json(await parseMomentsFromText(text, now), HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec de l'analyse d'une routine: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "L'assistant IA est momentanément indisponible, réessayez ou créez le moment à la main.",
    });
  }
};

export const parseTaskAudioHandler: AppRouteHandler<ParseTaskAudio> = async (c) => {
  const { audioBase64, format, now } = c.req.valid("json");

  try {
    const result = await parseTaskFromAudio(audioBase64, format, now);
    return c.json(result, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec du parsing IA (audio): ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "L'assistant IA est momentanément indisponible, réessayez ou créez la tâche manuellement.",
    });
  }
};

export const transcribeAudioHandler: AppRouteHandler<TranscribeAudio> = async (c) => {
  const { audioBase64, format } = c.req.valid("json");

  try {
    const text = await transcribeWithGroqWhisper(audioBase64, format);
    return c.json({ text }, HttpStatusCodes.OK);
  } catch (error) {
    c.var.logger.error(`Échec de la transcription Whisper: ${error}`);
    return errorJsonMessage(c, {
      status: HttpStatusCodes.INTERNAL_SERVER_ERROR,
      message: "La transcription audio a échoué, réessayez.",
    });
  }
};
