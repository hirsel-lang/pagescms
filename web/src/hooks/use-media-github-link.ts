import { useRepositoryGitHubLink } from './use-repository-github-link'

/** Media lives in the repository itself, so a media file links to GitHub when the repository does. */
export function useMediaGitHubLink(
  media: { name: string; input: string } | undefined,
) {
  return useRepositoryGitHubLink() && !!media
}
