import { render } from '@test-utils';
import { describe, expect, it } from 'vitest';
import CommunityLoading from './community/loading';
import JobDetailLoading from './jobs/[jobId]/loading';
import MessagesLoading from './messages/loading';
import ProfileLoading from './profile/loading';

describe('Route-specific loading skeletons', () => {
  it('renders community, messages, profile, and job detail loading skeletons cleanly', () => {
    const routes = [
      { name: 'community', Component: CommunityLoading },
      { name: 'messages', Component: MessagesLoading },
      { name: 'profile', Component: ProfileLoading },
      { name: 'job-detail', Component: JobDetailLoading },
    ];

    for (const { Component } of routes) {
      const { container, unmount } = render(<Component />);
      expect(container.querySelectorAll('.mantine-Skeleton-root').length).toBeGreaterThanOrEqual(3);
      unmount();
    }
  });
});
