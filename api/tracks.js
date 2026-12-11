import { MUSIC_TRACKS } from "../app/composer.mjs";

export default function handler(req, res) {
  res.status(200).json(MUSIC_TRACKS);
}
